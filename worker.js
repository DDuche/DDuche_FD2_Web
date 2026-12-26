// 게임(파이썬)이 도는 일꾼: 자료는 처음 열 때만 받아 오고, 그리기는 WebGL로.
import { loadPyodide } from './py/pyodide.mjs';
let gl, prog, loc, canvas, py, boot, FS, W = 1920, H = 1080;
const tex = new Map(); const stat = { files: 0, bytes: 0, loadMs: 0 };
self.stat = stat;
const VS = `#version 300 es
in vec2 p; uniform vec4 r, uv; uniform vec2 s; out vec2 t;
void main(){ vec2 q=r.xy+p*r.zw; t=mix(uv.xy,uv.zw,p); gl_Position=vec4(q.x/s.x*2.-1.,1.-q.y/s.y*2.,0,1); }`;
const FSH = `#version 300 es
precision highp float; in vec2 t; out vec4 o; uniform sampler2D a, b; uniform float al, sh, rows;
void main(){ if(rows<.5){ o=texture(a,t); o.a*=al; return; }
 float v=floor(texture(a,t).r*255.+.5); if(v>=254.5) discard;
 float r=floor(v/16.), i=mod(v-r*16.+sh,16.); o=vec4(texture(b,vec2((i+.5)/16.,(r+.5)/rows)).rgb,al); }`;
function initGL(c) {
  canvas = c; gl = c.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  const sh = (k, src) => { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FSH));
  gl.linkProgram(prog); gl.useProgram(prog);
  loc = Object.fromEntries(['r', 'uv', 's', 'a', 'b', 'al', 'sh', 'rows'].map(n => [n, gl.getUniformLocation(prog, n)]));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1i(loc.a, 0); gl.uniform1i(loc.b, 1); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
}
self.web_upload = (id, w, h, gray, data) => {
  let t = tex.get(id); gl.activeTexture(gl.TEXTURE0);
  if (!t) { t = { h: gl.createTexture(), f: -1 }; tex.set(id, t); }
  gl.bindTexture(gl.TEXTURE_2D, t.h); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gray ? gl.R8 : gl.RGBA8, w, h, 0, gray ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); t.f = 1;
};
self.web_drop = id => { const t = tex.get(id); if (t) { gl.deleteTexture(t.h); tex.delete(id); } };
const bind = (unit, id, f) => {
  const t = tex.get(id); gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D, t.h);
  if (t.f !== f) { t.f = f; const v = f ? gl.LINEAR : gl.NEAREST; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, v); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, v); }
};
let last = null;
self.web_draw = (d, w, h) => { last = d; W = w; H = h; paint(); };
function paint() {
  if (!last || !gl) return; const d = last;
  const k = Math.min(canvas.width / W, canvas.height / H), vw = Math.round(W * k), vh = Math.round(H * k);
  gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.viewport((canvas.width - vw) >> 1, (canvas.height - vh) >> 1, vw, vh);
  gl.uniform2f(loc.s, W, H);
  for (let i = 0; i < d.length; i += 14) {
    const p = d[i + 11]; bind(gl.TEXTURE0, d[i], p ? 0 : d[i + 10]); if (p) bind(gl.TEXTURE1, p, 0);
    gl.uniform4f(loc.r, d[i + 1], d[i + 2], d[i + 3], d[i + 4]); gl.uniform4f(loc.uv, d[i + 5], d[i + 6], d[i + 7], d[i + 8]);
    gl.uniform1f(loc.al, d[i + 9]); gl.uniform1f(loc.rows, d[i + 12]); gl.uniform1f(loc.sh, d[i + 13]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
self.web_post = (...a) => postMessage(a);
// 자료 파일: 크기만 알려 두고 처음 읽을 때 통째로 받음
function lazy(root, list) {
  const dirs = new Set(['']);
  const mk = p => { if (dirs.has(p)) return; const i = p.lastIndexOf('/'); mk(i < 0 ? '' : p.slice(0, i)); FS.mkdir(root + '/' + p); dirs.add(p); };
  const fetchIn = node => {
    if (!node.url) return; const t0 = performance.now(), x = new XMLHttpRequest(); x.open('GET', node.url, false); x.responseType = 'arraybuffer'; x.send();
    if (x.status !== 200) throw new FS.ErrnoError(44);
    const b = new Uint8Array(x.response); node.url = null; node.contents = b; node.usedBytes = b.length;
    stat.files++; stat.bytes += b.length; stat.loadMs += performance.now() - t0;
  };
  for (const [name, size] of list) {
    const i = name.lastIndexOf('/'); mk(i < 0 ? '' : name.slice(0, i));
    const node = FS.createFile(root + (i < 0 ? '' : '/' + name.slice(0, i)), name.slice(i + 1), {}, true, true);
    node.url = 'data/' + name.split('/').map(encodeURIComponent).join('/');
    const ops = node.stream_ops, nops = node.node_ops;
    node.node_ops = { ...nops, getattr: n => { const a = nops.getattr(n); if (n.url) { a.size = size; a.blocks = Math.ceil(size / 512); } return a; } };
    const wrap = {}; for (const k in ops) wrap[k] = (s, ...a) => { fetchIn(s.node); return ops[k](s, ...a); };
    node.stream_ops = wrap;
  }
}
let queue = [];
onmessage = async e => {
  const m = e.data;
  if (m.type !== 'init') { queue.push(m); return; }
  try {
    initGL(m.canvas); canvas.width = m.w; canvas.height = m.h;
    const T = performance.now(), step = s => postMessage(['load', s, Math.round(performance.now() - T)]);
    step('파이썬 준비'); py = await loadPyodide({ indexURL: new URL('./py/', self.location).href, stdout: s => postMessage(['log', s]), stderr: s => postMessage(['log', s]) });
    FS = py.FS; step('그림 도구'); await py.loadPackage(['pillow']);
    FS.mkdir('/game');
    const pack = await fetch('pack.bin');
    if (pack.ok) {   // 올린 판: 암호화한 묶음 하나
      const all = +pack.headers.get('content-length') || 0, rd = pack.body.getReader(), parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; step('게임 받는 중 ' + (got / 1048576).toFixed(0) + (all ? ' / ' + (all / 1048576).toFixed(0) : '') + 'MB'); }
      const b = new Uint8Array(await new Blob(parts).arrayBuffer()), M = [0x3c, 0x91, 0xe7, 0x5a, 0x08, 0xd2, 0x4f, 0xb6, 0xa1, 0x7e, 0x55, 0xc3, 0x19, 0x0b, 0xf2, 0x84];
      const k = await crypto.subtle.importKey('raw', b.slice(0, 16).map((v, i) => v ^ M[i]), 'AES-CTR', false, ['decrypt']);
      step('게임 푸는 중'); py.unpackArchive(await crypto.subtle.decrypt({ name: 'AES-CTR', counter: b.slice(16, 32), length: 128 }, k, b.subarray(32)), 'zip', { extractDir: '/game' });
    } else {   // 개발판: 낱개 파일을 쓸 때마다 받음
      py.unpackArchive(await (await fetch('code.zip')).arrayBuffer(), 'zip', { extractDir: '/game' });
      lazy('/game', await (await fetch('files.json')).json());
    }
    FS.mkdirTree('/home/pyodide/.local/share'); FS.mount(FS.filesystems.IDBFS, {}, '/home/pyodide/.local/share');
    await new Promise(r => FS.syncfs(true, r));
    step('게임 시작'); py.runPython(`import sys, os
os.chdir('/game'); sys.path[:0] = ['/game/web/shim', '/game']
import web_boot`);
    boot = py.pyimport('web_boot'); self.py = py; boot.start(m.args, m.raw); boot.resize(m.w, m.h); step('끝');
    requestAnimationFrame(loop); setInterval(() => FS.syncfs(false, () => {}), 5000);
  } catch (err) { postMessage(['log', '오류 ' + (err.stack || err)]); postMessage(['load', '오류: ' + err, 0]); }
};
let n = 0, busy = 0, worst = 0, since = 0;
function loop() {
  for (const m of queue.splice(0)) {
    if (m.type === 'pointer') boot.pointer(m.kind, m.x, m.y, m.button, m.id);
    else if (m.type === 'key') boot.key(m.down, m.code, m.text, m.mods);
    else if (m.type === 'size') { canvas.width = m.w; canvas.height = m.h; boot.resize(m.w, m.h); paint(); }
    else if (m.type === 'eval') { let r; try { r = py.runPython(m.code); if (r && r.toJs) r = JSON.stringify(r.toJs()); } catch (e) { r = String(e); } postMessage(['eval', m.id, r]); }
  }
  let ms; try { ms = boot.frame(); } catch (e) { postMessage(['log', '오류 ' + e]); }
  busy += ms; worst = Math.max(worst, ms);
  if (++n % 60 === 0) { const now = performance.now(), fps = 60000 / (now - since); since = now; postMessage(['perf', busy / 60, worst, py._module.HEAPU8.length / 1048576, stat.files, stat.bytes / 1048576, fps]); busy = worst = 0; }
  requestAnimationFrame(loop);
}
