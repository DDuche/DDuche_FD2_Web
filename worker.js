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
// ---- 나중에 받는 자료: 조각(c/<해시>.bin) 하나에 같이 쓰이는 파일 여럿. 미리 부탁한 것(web_want)은 뒤에서 받고, 그 전에 읽으면 그 자리에서 받음
const SB = new Uint8Array(256), T0 = new Uint32Array(256), T1 = new Uint32Array(256), T2 = new Uint32Array(256), T3 = new Uint32Array(256);
{ const p = new Uint8Array(512), l = new Uint8Array(256); let x = 1; for (let i = 0; i < 255; i++) { p[i] = p[i + 255] = x; l[x] = i; x ^= (x << 1) ^ (x & 128 ? 0x11b : 0); }
  for (let i = 0; i < 256; i++) { const v = i ? p[255 - l[i]] : 0; let r = v; for (let k = 1; k < 5; k++) r ^= (v << k | v >> (8 - k)) & 255; const s = SB[i] = r ^ 0x63, d = (s << 1 ^ (s & 128 ? 0x11b : 0)) & 255;
    T0[i] = d << 24 | s << 16 | s << 8 | (d ^ s); T1[i] = T0[i] >>> 8 | T0[i] << 24; T2[i] = T0[i] >>> 16 | T0[i] << 16; T3[i] = T0[i] >>> 24 | T0[i] << 8; } }
let RK;
function setKey(k) {
  RK = new Uint32Array(44); const d = new DataView(k.buffer, k.byteOffset, 16); for (let i = 0; i < 4; i++) RK[i] = d.getUint32(i * 4);
  for (let i = 4, rc = 1; i < 44; i++) { let t = RK[i - 1]; if (i % 4 === 0) { t = (SB[t >>> 16 & 255] << 24 | SB[t >>> 8 & 255] << 16 | SB[t & 255] << 8 | SB[t >>> 24]) ^ rc << 24; rc = (rc << 1 ^ (rc & 128 ? 0x11b : 0)) & 255; } RK[i] = RK[i - 4] ^ t; }
}
function ctr(data, iv) {   // AES-CTR(그 자리에서 바로 풀어야 해 브라우저 것 대신 — 1MB에 0.01초쯤)
  const d = new DataView(iv.buffer, iv.byteOffset, 16), c = [0, 4, 8, 12].map(i => d.getUint32(i)), n = data.length, K = RK;
  const pad = n & 3 ? new Uint8Array(n + 4 - (n & 3)) : data; if (pad !== data) pad.set(data);
  const w = new Uint32Array(pad.buffer, pad.byteOffset, pad.length >> 2), sw = v => v << 24 | (v & 0xff00) << 8 | v >>> 8 & 0xff00 | v >>> 24;
  for (let o = 0; o < w.length; o += 4) {
    let a = c[0] ^ K[0], b = c[1] ^ K[1], e = c[2] ^ K[2], f = c[3] ^ K[3], k = 4;
    for (let r = 1; r < 10; r++, k += 4) {
      const A = T0[a >>> 24] ^ T1[b >>> 16 & 255] ^ T2[e >>> 8 & 255] ^ T3[f & 255] ^ K[k], B = T0[b >>> 24] ^ T1[e >>> 16 & 255] ^ T2[f >>> 8 & 255] ^ T3[a & 255] ^ K[k + 1];
      const E = T0[e >>> 24] ^ T1[f >>> 16 & 255] ^ T2[a >>> 8 & 255] ^ T3[b & 255] ^ K[k + 2], F = T0[f >>> 24] ^ T1[a >>> 16 & 255] ^ T2[b >>> 8 & 255] ^ T3[e & 255] ^ K[k + 3]; a = A; b = B; e = E; f = F; }
    const z = (p, q, r, s, i) => sw((SB[p >>> 24] << 24 | SB[q >>> 16 & 255] << 16 | SB[r >>> 8 & 255] << 8 | SB[s & 255]) ^ K[40 + i]);
    w[o] ^= z(a, b, e, f, 0); if (o + 1 < w.length) w[o + 1] ^= z(b, e, f, a, 1); if (o + 2 < w.length) w[o + 2] ^= z(e, f, a, b, 2); if (o + 3 < w.length) w[o + 3] ^= z(f, a, b, e, 3);
    if (!(c[3] = c[3] + 1 >>> 0) && !(c[2] = c[2] + 1 >>> 0) && !(c[1] = c[1] + 1 >>> 0)) c[0] = c[0] + 1 >>> 0;
  }
  return pad.subarray(0, n);
}
const HOLD = 128 << 20;   // 풀어 둔 조각 한도(넘으면 오래 안 쓴 것부터 버림 — 다시 쓰면 브라우저가 보관한 것을 읽음)
const chunkOf = new Map(), waiting = new Set(), line = []; let held = 0, tick = 0;
self.MISS = [];   // 미리 받지 못해 그 자리에서 받은 파일(점검용)
function put(c, buf) {
  if (c.data) return; c.data = ctr(new Uint8Array(buf), c.iv); held += c.size; c.used = ++tick; stat.files++; stat.bytes += c.size;
  if (held > HOLD) for (const o of [...new Set(chunkOf.values())].filter(o => o.data && o !== c).sort((p, q) => q.read - p.read || p.used - q.used)) {   // 읽은 것부터, 미리 받아만 둔 것은 나중에
    if (held <= HOLD * .8) break; o.data = null; o.read = 0; held -= o.size; for (const n of o.nodes) n.contents = null; }
}
function need(node) {
  const c = node.chunk; if (!c) return;
  if (!c.data) {
    const t0 = performance.now(); let x;
    for (let k = 0; k < 4; k++) { try { x = new XMLHttpRequest(); x.open('GET', c.url, false); x.responseType = 'arraybuffer'; x.send(); if (x.status === 200) break; } catch (e) { x = null; } }
    if (!x || x.status !== 200) throw new FS.ErrnoError(29);
    put(c, x.response); const ms = performance.now() - t0; stat.loadMs += ms; self.MISS.push([node.path, Math.round(ms)]);
  }
  c.used = ++tick; c.read = 1; if (!node.contents) node.contents = c.data.subarray(node.at, node.at + node.usedBytes);
}
function chunks(list) {
  const dirs = new Set(['']);
  const mk = p => { if (dirs.has(p)) return; const i = p.lastIndexOf('/'); mk(i < 0 ? '' : p.slice(0, i)); FS.mkdirTree('/game/' + p); dirs.add(p); };
  let ops = null, nops = null;
  for (const [name, iv, files] of list) {
    const c = { url: 'c/' + name + '.bin', iv: Uint8Array.from(iv.match(/../g), h => parseInt(h, 16)), nodes: [], data: null, size: 0, used: 0, read: 0 };
    for (const [path, size] of files) {
      const i = path.lastIndexOf('/'); mk(path.slice(0, i));
      const node = FS.createFile('/game/' + path.slice(0, i), path.slice(i + 1), {}, true, false);
      if (!ops) { const so = node.stream_ops, no = node.node_ops; ops = {}; for (const k in so) ops[k] = (s, ...a) => { need(s.node); return so[k](s, ...a); };
        ops.llseek = (s, off, wh) => { const p = wh === 1 ? off + s.position : wh === 2 ? off + s.node.usedBytes : off; if (p < 0) throw new FS.ErrnoError(28); return p; };
        nops = { ...no, getattr: n => { const c0 = n.contents; if (!c0) n.contents = []; const a = no.getattr(n); n.contents = c0; a.size = n.usedBytes; a.blocks = Math.ceil(a.size / 512); return a; } }; }
      Object.assign(node, { chunk: c, at: c.size, usedBytes: size, contents: null, path, stream_ops: ops, node_ops: nops }); c.nodes.push(node); c.size += size; chunkOf.set(path, c);
    }
  }
}
async function pull() {
  while (line.length) {
    const c = line.shift(); if (c.data) { waiting.delete(c); continue; }
    try { const r = await fetch(c.url); if (!r.ok) throw Error(r.status); put(c, await r.arrayBuffer()); waiting.delete(c); }
    catch (e) { c.tries = (c.tries || 0) + 1; if (c.tries > 8) waiting.delete(c); else { await new Promise(r => setTimeout(r, 500 * c.tries)); line.push(c); } }
  }
  pullers--;
}
let pullers = 0;
// 미리 받기: 경로 목록('\n'으로 이은 글). now = 줄 맨 앞에. 돌려줌 = 아직 못 받은 바이트
self.web_want = (text, now) => { const add = [], set = new Set(text.split('\n').map(p => chunkOf.get(p)).filter(Boolean)); let left = 0;
  if (now) for (const o of chunkOf.values()) if (o.data && !set.has(o)) o.read = 1;   // 새 단계: 지난 단계 것은 안 읽었어도 버려도 됨
  for (const c of set) { if (c.data) { c.used = ++tick; continue; } if ((c.tries || 0) > 8) continue; left += c.size; if (!waiting.has(c)) { waiting.add(c); add.push(c); } }
  if (now) line.unshift(...add); else line.push(...add); while (pullers < 6 && pullers < line.length) { pullers++; pull(); } return left; };
self.web_idle = () => !waiting.size;
let queue = [], syncing = false;
const sync = () => { if (syncing) return; syncing = true; FS.syncfs(false, () => { syncing = false; }); };
onmessage = async e => {
  const m = e.data;
  if (m.type !== 'init') { queue.push(m); return; }
  try {
    initGL(m.canvas); canvas.width = m.w; canvas.height = m.h;
    const T = performance.now(), step = s => postMessage(['load', s, Math.round(performance.now() - T)]);
    step('파이썬 준비'); py = await loadPyodide({ indexURL: new URL('./py/', self.location).href, stdout: s => postMessage(['log', s]), stderr: s => postMessage(['log', s]) });
    FS = py.FS; step('그림 도구'); await py.loadPackage(['pillow']);
    FS.mkdir('/game');
    const pack = await fetch('pack.bin'); if (!pack.ok) throw Error('게임 자료를 받지 못했습니다');
    {
      const all = +pack.headers.get('content-length') || 0, rd = pack.body.getReader(), parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; step('게임 받는 중 ' + (got / 1048576).toFixed(0) + (all ? ' / ' + (all / 1048576).toFixed(0) : '') + 'MB'); }
      const b = new Uint8Array(await new Blob(parts).arrayBuffer()), M = [0x3c, 0x91, 0xe7, 0x5a, 0x08, 0xd2, 0x4f, 0xb6, 0xa1, 0x7e, 0x55, 0xc3, 0x19, 0x0b, 0xf2, 0x84];
      const raw = b.slice(0, 16).map((v, i) => v ^ M[i]); setKey(raw);
      const k = await crypto.subtle.importKey('raw', raw, 'AES-CTR', false, ['decrypt']);
      step('게임 푸는 중'); py.unpackArchive(await crypto.subtle.decrypt({ name: 'AES-CTR', counter: b.slice(16, 32), length: 128 }, k, b.subarray(32)), 'zip', { extractDir: '/game' });
    chunks(JSON.parse(FS.readFile('/game/chunks.json', { encoding: 'utf8' })));
    }
    FS.mkdirTree('/home/pyodide/.local/share'); FS.mount(FS.filesystems.IDBFS, {}, '/home/pyodide/.local/share');
    await new Promise(r => FS.syncfs(true, r));
    step('게임 시작'); py.runPython(`import sys, os
os.chdir('/game'); sys.path[:0] = ['/game/web/shim', '/game']
import web_boot`);
    boot = py.pyimport('web_boot'); self.py = py; boot.start(m.args); boot.resize(m.w, m.h); step('끝');
    requestAnimationFrame(loop); setInterval(sync, 5000);
  } catch (err) { postMessage(['log', '오류 ' + (err.stack || err)]); postMessage(['load', '오류: ' + err, 0]); }
};
let n = 0, busy = 0, worst = 0, since = 0;
function loop() {
  for (const m of queue.splice(0)) try {   // 누름 하나가 잘못돼도 화면은 계속 돌게
    if (m.type === 'pointer') boot.pointer(m.kind, m.x, m.y, m.button, m.id);
    else if (m.type === 'key') boot.key(m.down, m.code, m.text, m.mods);
    else if (m.type === 'pad') boot.pad(m.kind, m.pad, m.n, m.v);
    else if (m.type === 'password') boot.password(m.text === null ? undefined : m.text);
    else if (m.type === 'save') sync();
    else if (m.type === 'size') { canvas.width = m.w; canvas.height = m.h; boot.resize(m.w, m.h); paint(); }
    else if (m.type === 'eval') { let r; try { r = py.runPython(m.code); if (r && r.toJs) r = JSON.stringify(r.toJs()); } catch (e) { r = String(e); } postMessage(['eval', m.id, r]); }
  } catch (e) { postMessage(['log', '오류 ' + e]); }
  let ms; try { ms = boot.frame(); } catch (e) { postMessage(['log', '오류 ' + e]); }
  busy += ms; worst = Math.max(worst, ms);
  if (++n % 60 === 0) { const now = performance.now(), fps = 60000 / (now - since); since = now; postMessage(['perf', busy / 60, worst, py._module.HEAPU8.length / 1048576, stat.files, stat.bytes / 1048576, fps]); busy = worst = 0; }
  requestAnimationFrame(loop);
}
