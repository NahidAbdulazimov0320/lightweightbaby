'use strict';
/* The 3D muscle figure (Progress, Muscles): front and back side by side, plain WebGL, no library.

   Body.show(box, {level, pick, onPick, full})   draws it into a box
     level    {muscle group: above 0 up to 1}: red, the more the deeper. Groups that are not in it stay grey
     pick     name of the muscle shown in blue
     onPick   called with [name, group] of the tapped muscle, or null when none was hit
     full     the box fills the screen: upright there is one big figure, with Front and Back buttons under it
   Body.hide()                             lets go of most of its memory while other screens are open

   A sideways drag turns it, two fingers zoom, up and down still scrolls the page. On the full screen nothing scrolls:
   there up and down moves along the enlarged body.

   body.v2.bin holds the left half and the midline of the body; the other half is the same data drawn as a mirror image.
   src/body/ makes the file from a free model, see "Credits" in README.md. A changed model needs a new file name (v3),
   because phones keep the old file when the app updates. */
{
const FILE = 'body.v2.bin';
const TALL = 1.78, WIDE = .7;   // metres one figure needs, in any direction it is turned
const LOOK = {
  light: { base: '#b3a8a6', pale: '#e9e2dd', few: '#f4b9b1', many: '#b00c1b', picked: '#2f6fd8', lift: .3 },
  dark:  { base: '#6c6469', pale: '#b9b1b2', few: '#8c5356', many: '#ff3a47', picked: '#5b9bff', lift: .16 }
};

/* per corner: p place (0.1 mm), k part number and how much it is muscle (0 tendon or bone), n direction, a shade */
const VERTEX = `
attribute vec3 p, n; attribute vec2 k; attribute float a;
uniform vec4 c[100]; uniform float side; uniform vec2 turn, at, size;
varying vec3 vn; varying vec4 vc; varying vec3 vk;
vec3 spin(vec3 v) { v.x *= side; return vec3(v.x * turn.x + v.z * turn.y, v.y, v.z * turn.x - v.x * turn.y); }
void main() {
  vec3 q = spin(p / 10000. - vec3(0., .86, 0.));
  float w = 1. - q.z / 6.;                       // seen from 6 m away
  gl_Position = vec4(q.xy * size + at * w, -q.z * .9, w);
  vn = spin(n); vc = c[int(k.x + .5)]; vk = vec3(k.x, k.y, a);
}`;
const PIXEL = `
precision highp float;
uniform vec3 pale, picked; uniform float ids, lift;
varying vec3 vn; varying vec4 vc; varying vec3 vk;
void main() {
  if (ids > .5) { gl_FragColor = vec4(floor(vk.x + .5) / 255., 0., 0., 1.); return; }
  vec3 n = normalize(vn); if (n.z < 0.) n = normalize(vec3(n.xy, -n.z * .3));
  vec3 col = mix(mix(pale, picked, vc.a * .5), vc.rgb, smoothstep(.15, .85, vk.y));
  float shade = mix(.35, 1., vk.z);
  float key = max(dot(n, normalize(vec3(-.45, .55, .75))), 0.), fill = max(dot(n, normalize(vec3(.7, .1, .5))), 0.);
  float shine = pow(max(dot(n, normalize(vec3(-.25, .35, 1.))), 0.), 26.) * .1, rim = pow(1. - max(n.z, 0.), 3.) * .1;
  vec3 o = shade * (col * (lift + .95 * key + .28 * fill + .08 + .08 * n.y) + shine + rim * (col + .25));
  gl_FragColor = vec4(pow(min(o, 1.), vec3(1. / 2.2)), 1.);
}`;

let model, loading, cv, back, sides, gl, U, probe, box = null, frame = 0, move = null, lost = 0;
let opt = { level: {}, pick: null, onPick() {}, full: false };
let yaw = 0, zoom = 1, px = 0, py = 0;             // how it is turned, enlarged and shifted (px from the middle)
let single = false, tapped = 0;                    // one figure instead of two; the side the last tap was on (0 front, PI back)
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const calm = matchMedia('(prefers-reduced-motion: reduce)'), night = matchMedia('(prefers-color-scheme: dark)');
const resized = new ResizeObserver(() => ask());

const load = () => loading ||= fetch(FILE).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then(b => {
  const n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
  model = { ...h, corners: new Uint8Array(b, 4 + n, h.v * 12), faces: new Uint8Array(b, 4 + n + h.v * 12) };
}).catch(e => { loading = null; throw e; });

function start() {
  cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Body from the front and from the back. The list below has the same numbers.');
  gl = cv.getContext('webgl', { alpha: true, antialias: true });
  if (!gl) { cv = null; throw Error('no WebGL'); }
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, PIXEL]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
  gl.linkProgram(prog); gl.useProgram(prog);
  U = Object.fromEntries(['c', 'side', 'turn', 'at', 'size', 'pale', 'picked', 'ids', 'lift'].map(k => [k, gl.getUniformLocation(prog, k)]));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, model.corners, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.faces, gl.STATIC_DRAW);
  for (const [name, count, type, norm, offset] of [['p', 3, gl.SHORT, false, 0], ['k', 2, gl.UNSIGNED_BYTE, false, 6], ['n', 3, gl.BYTE, true, 8], ['a', 1, gl.UNSIGNED_BYTE, true, 11]]) {
    const at = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, count, type, norm, 12, offset);
  }
  gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
  probe = null; touch(cv);
  back = document.createElement('button'); back.type = 'button'; back.className = 'figr'; back.hidden = true; back.setAttribute('aria-label', 'Back to the normal view');
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v6h6M4.6 15a8 8 0 1 0 1.5-8.4L4 10"/></svg>'; back.onclick = () => glide(single && Math.cos(yaw) < 0 ? Math.PI : 0, true);
  sides = document.createElement('div'); sides.className = 'figs'; sides.hidden = true;
  ['Front', 'Back'].forEach((t, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => glide(i * Math.PI); sides.append(b); });
  /* phones may take the graphics memory away, mostly while the app is in the background */
  cv.addEventListener('webglcontextlost', e => { const c = cv; e.preventDefault(); setTimeout(() => { if (c == cv && !document.hidden) again(); }, 300); });
}
function again() { if (!box || lost++ > 5) return; for (const e of [cv, back, sides]) e?.remove(); cv = null; show(box, {}).catch(() => {}); }

/* ---------- drawing ---------- */
const ask = () => { if (box && !frame) frame = requestAnimationFrame(paint); };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), light = c => c.map(x => x ** 2.2);   // light: for the shader, which adds light up
function both(w, h) {
  const s = Math.min(h / TALL, w / (single ? 1 : 2) / WIDE) * zoom * 2;
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform2f(U.size, s / w, s / h);
  for (const k of single ? [0] : [-1, 1]) {
    const t = yaw + (k > 0 ? Math.PI : 0);
    gl.uniform2f(U.turn, Math.cos(t), Math.sin(t)); gl.uniform2f(U.at, k * .5 * zoom + 2 * px / w, -2 * py / h);
    gl.uniform1f(U.side, 1); gl.drawElements(gl.TRIANGLES, model.m + model.c, gl.UNSIGNED_SHORT, 0);
    gl.uniform1f(U.side, -1); gl.drawElements(gl.TRIANGLES, model.m, gl.UNSIGNED_SHORT, 0);
  }
}
function paint(now) {
  frame = 0; if (!box || !cv || gl.isContextLost()) return;
  if (move && now && !move(now)) move = null;
  single = opt.full && innerWidth < innerHeight; box.classList.toggle('one', single);
  const w = box.clientWidth, h = box.clientHeight, r = Math.min(3, devicePixelRatio || 1), W = Math.round(w * r), H = Math.round(h * r); if (!W || !H) return;
  if (cv.width != W || cv.height != H) { cv.width = W; cv.height = H; }
  const look = LOOK[+getComputedStyle(box).color.match(/\d+/)[0] > 128 ? 'dark' : 'light'], c = new Float32Array(400);   // light text means the dark look
  const few = rgb(look.few), many = rgb(look.many);
  [[], ...model.parts].forEach(([name, group], i) => {                                 // grey, a step between few and many, or blue for the tapped one
    const t = opt.level[group], picked = i && name == opt.pick;
    c.set([...light(picked ? rgb(look.picked) : t ? few.map((x, j) => x + (many[j] - x) * t) : rgb(look.base)), picked ? 1 : 0], i * 4);
  });
  gl.uniform4fv(U.c, c); for (const k of ['pale', 'picked']) gl.uniform3fv(U[k], light(rgb(look[k])));
  gl.uniform1f(U.lift, look.lift); gl.uniform1f(U.ids, 0); gl.viewport(0, 0, W, H); both(w, h);
  back.hidden = zoom == 1 && Math.abs(Math.sin(single ? yaw : yaw / 2)) < .01;
  sides.hidden = !single; [...sides.children].forEach((b, i) => { const on = (Math.cos(yaw) < 0) == i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  if (move) ask();
}

/* the muscle at a point, or the nearest one within a fingertip: the same picture again, with part numbers for colours */
function hit(x, y) {
  const R = 10, N = 2 * R + 1, w = box.clientWidth, h = box.clientHeight, d = new Uint8Array(N * N * 4);
  if (!probe) {
    probe = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, probe);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
    for (const f of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, gl.createRenderbuffer()); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, N, N);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, gl.getParameter(gl.RENDERBUFFER_BINDING));
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, probe); gl.viewport(Math.round(R - x), Math.round(R - (h - y)), Math.round(w), Math.round(h));
  gl.uniform1f(U.ids, 1); both(w, h); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  let part = 0, near = R * R + 1;
  for (let i = 0; i < N * N; i++) { const far = (i % N - R) ** 2 + ((i / N | 0) - R) ** 2; if (d[i * 4] && far < near) { near = far; part = d[i * 4]; } }
  return part ? model.parts[part - 1] : null;
}

/* ---------- touch ---------- */
function touch(c) {
  const fingers = new Map; let from, turned, pinch, last, speed;
  const ends = e => { if (!fingers.delete(e.pointerId)) return false; pinch = null; return true; };
  c.addEventListener('pointerdown', e => {
    if (e.button) return;
    if (e.isPrimary) { fingers.clear(); pinch = null; }   // an earlier touch may have ended unseen, when the page was redrawn meanwhile
    c.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.offsetX, e.offsetY]); move = null;
    if (fingers.size == 1) { from = [e.offsetX, e.offsetY, e.timeStamp]; turned = false; speed = 0; } else turned = true;
  });
  c.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, [e.offsetX, e.offsetY]); const w = c.clientWidth, h = c.clientHeight;
    if (fingers.size == 2) {                     // zoom around the point between the fingers
      const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x = (a[0] + b[0] - w) / 2, y = (a[1] + b[1] - h) / 2;
      pinch ||= { d, zoom, x: (x - px) / zoom, y: (y - py) / zoom };
      zoom = clamp(pinch.zoom * d / pinch.d, 1, 6); shift(x - pinch.x * zoom, y - pinch.y * zoom); return ask();
    }
    if (fingers.size > 2) return;
    const dx = e.offsetX - from[0], dy = e.offsetY - from[1];
    if (!turned) { if (opt.full ? Math.hypot(dx, zoom > 1 ? dy : 0) < 7 : Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(dy)) { if (Math.hypot(dx, dy) > 12) from[2] = -1e9; return; } turned = true; last = null; }
    if (last) { const step = (e.offsetX - last[0]) * .011, dt = e.timeStamp - last[1]; yaw += step; if (dt > 0) speed = speed * .6 + .4 * step / dt; if (opt.full) shift(px, py + e.offsetY - last[2]); }
    last = [e.offsetX, e.timeStamp, e.offsetY]; ask();
  });
  c.addEventListener('pointerup', e => {
    if (!ends(e)) return;
    if (fingers.size) { last = null; speed = 0; return; }
    if (!turned) { if (e.timeStamp - from[2] < 700) { tapped = !single && e.offsetX > c.clientWidth / 2 + px ? Math.PI : 0; opt.onPick(hit(e.offsetX, e.offsetY)); } return; }
    if (last && e.timeStamp - last[1] < 60 && Math.abs(speed) > .0004 && !calm.matches) {   // let go while moving: it turns on and slows down
      let t = performance.now(), v = Math.max(-.012, Math.min(.012, speed)); move = now => { const dt = Math.max(0, Math.min(40, now - t)); t = now; yaw += v * dt; v *= Math.exp(-dt / 170); return Math.abs(v) > .0002; }; ask();
    }
  });
  c.addEventListener('pointercancel', ends);
  /* two fingers, or one that is turning it, must not scroll or zoom the page */
  c.addEventListener('touchstart', e => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
  c.addEventListener('touchmove', e => { if ((e.touches.length > 1 || turned) && e.cancelable) e.preventDefault(); }, { passive: false });
}
/* never further than the edges of the enlarged picture */
function shift(x, y) { const mx = (zoom - 1) * cv.clientWidth / 2, my = (zoom - 1) * cv.clientHeight / 2; px = clamp(x, -mx, mx); py = clamp(y, -my, my); }
/* turns smoothly to a side, the short way round; out: also back to the normal size */
function glide(to, out) {
  const y = Math.atan2(Math.sin(yaw - to), Math.cos(yaw - to)), z = zoom, x0 = px, y0 = py, t0 = performance.now();
  move = now => { const k = calm.matches ? 1 : clamp((now - t0) / (out ? 280 : 480), 0, 1), r = (1 - k) ** 3; yaw = to + y * r; if (out) { zoom = 1 + (z - 1) * r; px = x0 * r; py = y0 * r; } return k < 1; }; ask();
}

/* ---------- used by app.js ---------- */
async function show(el, o) {
  const was = opt.full; opt = { ...opt, ...o }; box = el;
  if (opt.full != was) { move = null; zoom = 1; px = py = 0; yaw = opt.full ? yaw + (opt.pick ? tapped : 0) : 0; }   // the big figure starts with the side of the tapped muscle
  if (!model) { await load(); if (box != el) return; }
  if (!cv || gl.isContextLost()) start();
  if (cv.parentNode != el) { el.replaceChildren(cv, back, sides); resized.disconnect(); resized.observe(el); }
  paint();
}
function hide() {
  if (!box) return;
  box = null; cancelAnimationFrame(frame); frame = 0; resized.disconnect(); move = null; yaw = px = py = lost = 0; zoom = 1;
  if (cv) cv.width = cv.height = 1;
}
night.addEventListener('change', ask);
document.addEventListener('visibilitychange', () => { if (!document.hidden && box && cv) gl.isContextLost() ? again() : ask(); });
window.Body = { show, hide };
}
