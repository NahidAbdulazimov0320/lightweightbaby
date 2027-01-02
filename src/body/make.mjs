/* Makes app/body.v2.bin, the 3D body on Progress, Muscles, from the free model Ecorche (see "Credits" in README.md).
   Only needed when the body itself should change: other names, other muscle groups, more detail.

     copy this file into an empty folder, then there:
     npm install meshoptimizer playwright
     git clone https://github.com/Charleeh/ecorche
     node make.mjs ecorche/model/ecorche.glb body.v3.bin

   Give a changed body a new file name (v3, v4...) and change FILE in app/body.js and the name in src/build.py:
   phones keep a file with a version in its name when the app updates.

   At the end it prints which muscles of the source stand behind each name, with the visible cm2 of the left half.
   Read that list after changing NAMES: a pattern that also matches a neighbour gives that neighbour the wrong name.

   Steps: read the model (one mesh per muscle and bone), cut away sheets that hide muscles, find out which triangles can be
   seen from outside, then keep the visible part of the left half and the midline, simplify it and give it names.

   The file: uint32 length of the header, the header as JSON {v, m, c, parts: [[name, muscle group], ...]}, then
   v corners of 12 bytes: int16 x, y, z (0.1 mm, y up, facing +z), uint8 part (0 = bone, else place in parts + 1),
   uint8 0 tendon to 255 muscle, int8 normal x, y, z, uint8 shade; then uint16 triangles: m numbers for the left half,
   which the app also draws as a mirror image, and c numbers for the midline. */
import { createRequire } from 'module';
import fs from 'fs';
import http from 'http';
import { MeshoptSimplifier as Simplifier } from 'meshoptimizer';
const { chromium } = createRequire(import.meta.url)('playwright');
const [source, target] = process.argv.slice(2);

/* shown name, muscle group of the app ('' = the app has none), pattern on the name in the source. The first match counts.
   The groups must be spelled like MUS in app/app.js. Small neighbours may share a name only if it is true for all of them. */
const NAMES = [
  ['Upper chest', 'Chest', /clavicular part of pectoralis/],
  ['Middle chest', 'Chest', /sternocostal part of pectoralis/],
  ['Lower chest', 'Chest', /abdominal part of pectoralis/],
  ['Pectoralis minor', 'Chest', /pectoralis minor/],
  ['Serratus anterior', '', /serratus anterior/],
  ['Rectus abdominis (six-pack)', 'Abs', /rectus abdominis|linea alba/],
  ['External oblique', 'Abs', /external oblique/],
  ['Internal oblique', 'Abs', /internal oblique/],
  ['Transversus abdominis', 'Abs', /transversus abdominis/],
  ['Intercostals (between the ribs)', '', /intercostal/],
  ['Subclavius', '', /subclavius/],
  ['Front deltoid', 'Front delts', /clavicular part of deltoid/],
  ['Side deltoid', 'Side delts', /acromial part of deltoid/],
  ['Rear deltoid', 'Rear delts', /spinal part of deltoid/],
  ['Upper trapezius', 'Traps', /descending part of trapezius/],
  ['Middle trapezius', 'Upper back', /transverse part of trapezius/],
  ['Lower trapezius', 'Upper back', /ascending part of trapezius/],
  ['Rhomboids', 'Upper back', /rhomboid/],
  ['Infraspinatus', 'Upper back', /infraspinatus/],
  ['Teres minor', 'Upper back', /teres minor/],
  ['Supraspinatus', 'Upper back', /supraspinatus/],
  ['Subscapularis', '', /subscapularis/],
  ['Teres major', 'Lats', /teres major/],
  ['Latissimus dorsi', 'Lats', /latissimus/],
  ['Lower back (erector spinae)', 'Lower back', /iliocostalis (lumb|thor)|longissimus thor|^spinalis thor/],
  ['Deep back muscles', 'Lower back', /multifidus (lumb|thor)|^rotatores|semispinalis thor/],
  ['Quadratus lumborum', 'Lower back', /quadratus lumborum/],
  ['Biceps, long head', 'Biceps', /long head of biceps brachii/],
  ['Biceps, short head', 'Biceps', /short head of biceps brachii/],
  ['Coracobrachialis', '', /coracobrachialis/],
  ['Brachialis', 'Biceps', /brachialis/],
  ['Triceps, long head', 'Triceps', /long head of triceps/],
  ['Triceps, outer head', 'Triceps', /lateral head of triceps/],
  ['Triceps, inner head', 'Triceps', /medial head of triceps/],
  ['Anconeus', 'Triceps', /anconeus/],
  ['Brachioradialis', 'Forearms', /brachioradialis/],
  ['Wrist extensors', 'Forearms', /extensor carpi/],
  ['Finger extensors', 'Forearms', /extensor (digitorum|digiti minimi|indicis)$/],
  ['Long thumb muscles', 'Forearms', /extensor pollicis|abductor pollicis longus/],
  ['Wrist flexors', 'Forearms', /flexor carpi|palmaris longus/],
  ['Finger flexors', 'Forearms', /flexor digitorum (superf|prof)|flexor pollicis longus/],
  ['Pronator teres', 'Forearms', /pronator teres/],
  ['Pronator quadratus', 'Forearms', /pronator quadratus/],
  ['Supinator', 'Forearms', /supinator/],
  ['Gluteus maximus', 'Glutes', /gluteus maximus/],
  ['Gluteus medius', 'Glutes', /gluteus medius/],
  ['Gluteus minimus', 'Glutes', /gluteus minimus/],
  ['Deep hip rotators', 'Glutes', /piriformis|gemellus|obturator|quadratus femoris/],
  ['Tensor fasciae latae', 'Glutes', /tensor fasciae/],
  ['Iliotibial band', '', /iliotibial/],
  ['Rectus femoris', 'Quads', /rectus femoris/],
  ['Vastus lateralis (outer thigh)', 'Quads', /vastus lateralis/],
  ['Vastus intermedius', 'Quads', /vastus intermedius/],
  ['Vastus medialis (teardrop)', 'Quads', /vastus medialis/],
  ['Sartorius', '', /sartorius/],
  ['Hip flexors (iliopsoas)', '', /iliacus|psoas/],
  ['Adductor longus', 'Adductors', /adductor longus/],
  ['Adductor brevis', 'Adductors', /adductor brevis/],
  ['Adductor magnus', 'Adductors', /adductor (magnus|minimus)/],
  ['Gracilis', 'Adductors', /gracilis/],
  ['Pectineus', 'Adductors', /pectineus/],
  ['Biceps femoris', 'Hamstrings', /biceps femoris/],
  ['Semitendinosus', 'Hamstrings', /semitendinosus/],
  ['Semimembranosus', 'Hamstrings', /semimembranosus/],
  ['Calf, inner head', 'Calves', /medial head of gastroc/],
  ['Calf, outer head', 'Calves', /lateral head of gastroc/],
  ['Soleus', 'Calves', /soleus/],
  ['Plantaris', 'Calves', /plantaris/],
  ['Popliteus', '', /popliteus/],
  ['Tibialis posterior', 'Calves', /tibialis posterior/],
  ['Toe flexors', 'Calves', /flexor (digitorum|hallucis) longus/],
  ['Achilles tendon', 'Calves', /calcaneal/],
  ['Tibialis anterior (shin)', '', /tibialis anterior/],
  ['Fibularis (outer shin)', '', /fibularis/],
  ['Toe extensors', '', /extensor (digitorum|hallucis) longus/],
  ['Sternocleidomastoid', 'Neck', /sternocleido/],
  ['Neck extensors', 'Neck', /splenius|semispinalis|cervicis|longissimus cap|rectus cap|obliquus cap/],
  ['Scalenes', 'Neck', /scalenus/],
  ['Levator scapulae', 'Neck', /levator scapulae/],
  ['Front of the neck', 'Neck', /hyoid|sternothyroid/],
  ['Jaw muscles', '', /masseter|temporalis|pterygoid/],
  ['Face muscles', '', /frontalis|orbicularis|nasalis|zygomaticus|labii|anguli|mentalis|risorius|procerus|corrugator/],
  ['Foot muscles', '', /foot|hallucis|digitorum brevis/],
  ['Hand muscles', '', /hand|pollicis/]
];
const clamp = x => Math.max(0, Math.min(1, x));
const quantile = (list, f) => { list.sort((a, b) => a - b); return list[Math.floor(list.length * f)]; };

/* ---------- 1. read the model ---------- */
const file = fs.readFileSync(source), jsonLength = file.readUInt32LE(12), gltf = JSON.parse(file.subarray(20, 20 + jsonLength)), bin = file.subarray(20 + jsonLength + 8);
function read(i) {
  const a = gltf.accessors[i], view = gltf.bufferViews[a.bufferView], offset = (view.byteOffset || 0) + (a.byteOffset || 0), size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  const [Type, get] = { 5120: [Int8Array, 'getInt8'], 5121: [Uint8Array, 'getUint8'], 5122: [Int16Array, 'getInt16'], 5123: [Uint16Array, 'getUint16'], 5125: [Uint32Array, 'getUint32'] }[a.componentType];
  const step = view.byteStride || size * Type.BYTES_PER_ELEMENT, out = new Type(a.count * size), data = new DataView(bin.buffer, bin.byteOffset);
  for (let k = 0; k < a.count; k++) for (let j = 0; j < size; j++) out[k * size + j] = data[get](offset + k * step + j * Type.BYTES_PER_ELEMENT, true);
  return out;
}
/* P places, N normals, C colours (4 per corner), I triangles; side left, right or midline; layer skeleton, deep muscles or superficial muscles */
const meshes = gltf.nodes.filter(n => n.mesh != null).map(n => {
  const p = gltf.meshes[n.mesh].primitives[0];
  return { ...n.extras, key: n.extras.name.toLowerCase().replace(/\b(left|right) /g, ''), P: read(p.attributes.POSITION), N: read(p.attributes.NORMAL), C: read(p.attributes.COLOR_0), I: Uint32Array.from(read(p.indices)) };
});

/* ---------- 2. cut away what hides muscles ---------- */
/* the border of a muscle: its widest |x| at a height, in 5 mm steps, smoothed. In metres; -1 where the muscle isn't */
function border(name) {
  const widest = {};
  for (const m of meshes) if (m.side == 'left' && name.test(m.key)) for (let i = 0; i < m.P.length; i += 3) { const y = Math.round(m.P[i + 1] / 50); widest[y] = Math.max(widest[y] ?? 0, m.P[i] / 1e4); }
  const step = k => { let s = 0, n = 0; for (let j = -2; j <= 2; j++) if (widest[k + j] != null) { s += widest[k + j]; n++; } return n ? s / n : -1; };
  return y => { const k = Math.floor(y * 200), a = step(k), b = step(k + 1); return a < 0 || b < 0 ? Math.max(a, b) : a + (b - a) * (y * 200 - k); };   // straight from step to step, otherwise a slanted edge looks like a saw
}
/* keeps the side where keep(|x|, y, z) > 0 and cuts triangles exactly along the border, so the edge is clean */
function cut(name, keep) {
  for (const m of meshes) if (name.test(m.key)) {
    const P = [...m.P], N = [...m.N], C = [...m.C], I = [], made = new Map, known = [];
    const value = v => known[v] ??= keep(Math.abs(P[v * 3]) / 1e4, P[v * 3 + 1] / 1e4, P[v * 3 + 2] / 1e4);
    const between = (a, b) => {
      const id = a < b ? a + '_' + b : b + '_' + a;
      if (!made.has(id)) {
        let lo = 0, hi = 1; const inside = value(a) > 0, at = t => [0, 1, 2].map(c => P[a * 3 + c] + (P[b * 3 + c] - P[a * 3 + c]) * t);
        for (let i = 0; i < 12; i++) { const t = (lo + hi) / 2, q = at(t); if (keep(Math.abs(q[0]) / 1e4, q[1] / 1e4, q[2] / 1e4) > 0 == inside) lo = t; else hi = t; }
        const n = P.length / 3, mix = (list, size) => { for (let c = 0; c < size; c++) list.push(Math.round(list[a * size + c] + (list[b * size + c] - list[a * size + c]) * lo)); };
        P.push(...at(lo).map(Math.round)); mix(N, 3); mix(C, 4); known[n] = 1e-9; made.set(id, n);
      }
      return made.get(id);
    };
    for (let i = 0; i < m.I.length; i += 3) {
      const t = [m.I[i], m.I[i + 1], m.I[i + 2]], out = [];
      for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; if (value(a) > 0) out.push(a); if (value(a) > 0 != value(b) > 0) out.push(between(a, b)); }
      for (let k = 2; k < out.length; k++) I.push(out[0], out[k - 1], out[k]);
    }
    Object.assign(m, { P: Int16Array.from(P), N: Int8Array.from(N), C: Uint8Array.from(C), I: Uint32Array.from(I) });
  }
}
/* the two thin sheets under the external oblique move 5 mm towards the middle of the body, otherwise they poke through it */
for (const m of meshes) if (/internal oblique|transversus abdominis/.test(m.key)) for (let i = 0; i < m.P.length; i += 3) {
  const x = m.P[i], z = m.P[i + 2] - 400, l = Math.hypot(x, z) || 1; m.P[i] -= Math.round(50 * x / l); m.P[i + 2] -= Math.round(50 * z / l);
}
const abs = border(/^rectus abdominis$/), fascia = border(/thoracolumbar fascia/), erector = border(/iliocostalis lumborum|longissimus thoracis/), trapezius = border(/ascending part of trapezius/);
cut(/external oblique|internal oblique|transversus abdominis/, (x, y, z) => z < 0 ? 1 : x - abs(y) + .008);            // their tendon sheet lies over the six-pack
cut(/abdominal part of pectoralis/, (x, y) => Math.max(y - 1.24, x - abs(y) + .008));                                  // would hang over the ribs now
cut(/latissimus/, (x, y) => y < 1.168 ? x - Math.min(fascia(y), erector(y)) + .003 : x - trapezius(y) + .006);         // its tendon sheet lies over the lower back; its top edge pokes through the trapezius
cut(/thoracolumbar fascia|serratus posterior inferior/, () => -1);                                                      // both lie over the lower back under the lats

/* ---------- 3. which triangles can be seen from outside ---------- */
/* draws everything from 48 sides, every triangle in its own colour. Deep muscles and bones stand back 5 mm, so they don't win against the muscle above them */
async function visible() {
  const total = meshes.reduce((n, m) => n + m.I.length / 3, 0), places = new Int16Array(total * 9), back = new Int16Array(total * 3); let k = 0, j = 0;
  for (const m of meshes) for (const i of m.I) { for (let c = 0; c < 3; c++) places[k++] = m.P[i * 3 + c]; back[j++] = m.layer == 'skeleton' ? 50 : /deep/.test(m.layer) ? 45 : 0; }
  const files = { '/places': places, '/back': back };
  const server = http.createServer((q, r) => { const f = files[q.url]; r.setHeader('content-type', f ? 'application/octet-stream' : 'text/html'); r.end(f ? Buffer.from(f.buffer) : '<canvas>'); }).listen(0);
  const browser = await chromium.launch(), page = await browser.newPage(); await page.goto(`http://localhost:${server.address().port}/`);
  const seen = await page.evaluate(async total => {
    const W = 900, H = 1800, canvas = document.querySelector('canvas'); canvas.width = W; canvas.height = H;
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true }), prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, `#version 300 es
      in vec3 p; in float d; uniform float y, t; flat out int id;
      void main() {
        vec3 q = p / 10000. - vec3(0, .87, 0);
        q = vec3(q.x * cos(y) + q.z * sin(y), q.y, q.z * cos(y) - q.x * sin(y)); q = vec3(q.x, q.y * cos(t) - q.z * sin(t), q.z * cos(t) + q.y * sin(t));
        id = gl_VertexID / 3 + 1; gl_Position = vec4(q.x / .47, q.y / .94, (d / 10000. - q.z) / 1.2, 1);
      }`], [gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; precision highp int; flat in int id; out vec4 o;
      void main() { o = vec4(float(id & 255), float((id >> 8) & 255), float((id >> 16) & 255), 255) / 255.; }`]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.linkProgram(prog); gl.useProgram(prog);
    for (const [name, url, size] of [['p', '/places', 3], ['d', '/back', 1]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Int16Array(await (await fetch(url)).arrayBuffer()), gl.STATIC_DRAW);
      const at = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.SHORT, false, 0, 0);
    }
    gl.enable(gl.DEPTH_TEST); gl.viewport(0, 0, W, H);
    const hit = new Uint8Array(total + 1), px = new Uint8Array(W * H * 4);
    for (const tilt of [-.5, 0, .5]) for (let i = 0; i < 16; i++) {
      gl.uniform1f(gl.getUniformLocation(prog, 'y'), i * Math.PI / 8 + tilt * .2); gl.uniform1f(gl.getUniformLocation(prog, 't'), tilt);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, total * 3); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let k = 0; k < px.length; k += 4) hit[px[k] | px[k + 1] << 8 | px[k + 2] << 16] = 1;
    }
    return Array.from({ length: total }, (_, i) => hit[i + 1]).join('');
  }, total);
  await browser.close(); server.close(); return seen;
}

/* ---------- 4. keep, simplify, name ---------- */
await Simplifier.ready;
const seen = await visible(), corners = [], left = [], middle = [], unnamed = new Set;
/* in the source bone is pale and muscle red with tendon in between; how bright it is, is the shade. The brightest of each is taken as full light */
const reds = [[], []]; for (const m of meshes) for (let i = 0; i < m.C.length; i += 20) reds[(m.C[i] - m.C[i + 1]) / m.C[i] > .6 ? 1 : 0].push(m.C[i]);
const brightest = reds.map(l => quantile(l, .97));
let first = 0; const behind = {};
for (const m of meshes) {
  const count = m.I.length / 3, start = first; first += count;
  const mirror = m.side == 'right';                                          // the right half is not needed, except one hand muscle that the source only has there
  if (mirror && !/flexor pollicis brevis/.test(m.key)) continue;
  const bone = m.layer == 'skeleton', part = bone ? 0 : NAMES.findIndex(n => n[2].test(m.key)) + 1, [name, group] = NAMES[part - 1] || ['', ''];
  if (!bone && !part) unnamed.add(m.name);
  const used = new Uint8Array(m.P.length / 3), faces = [];
  for (let i = 0; i < count; i++) if (seen[start + i] == '1') for (let j = 0; j < 3; j++) used[m.I[i * 3 + j]] = 1;
  for (let i = 0; i < m.I.length; i += 3) if (used[m.I[i]] || used[m.I[i + 1]] || used[m.I[i + 2]]) faces.push(m.I[i], m.I[i + 1], m.I[i + 2]);
  if (faces.length < 30) continue;
  if (!bone) for (let i = 0; i < count; i++) if (seen[start + i] == '1') {
    const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(j => m.P[m.I[i * 3 + k] * 3 + j] / 100)), u = b.map((v, j) => v - a[j]), w = c.map((v, j) => v - a[j]), l = behind[name || '(no name)'] ??= {};
    l[m.key] = (l[m.key] || 0) + Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
  }
  const fine = bone || /^(jaw|face|hand|foot)/i.test(name), places = Float32Array.from(m.P);      // bones, face, hands and feet have many small triangles: fewer stay
  const [simple] = Simplifier.simplify(Uint32Array.from(faces), places, 3, Math.floor(faces.length * (fine ? .16 : .3) / 3) * 3, (fine ? 16 : 7) / Simplifier.getScale(places, 3), []);
  /* muscles that lay under a sheet are shaded too dark in the source */
  const lighter = /^(rectus abdominis|linea alba|iliocostalis|longissimus|spinalis|multifidus)/.test(m.key) ? Math.max(1, .9 * brightest[1] / quantile([...new Set(simple)].map(v => m.C[v * 4]), .8)) : 1;
  const sign = mirror ? -1 : 1, placed = new Map;
  for (let i = 0; i < simple.length; i += 3) {
    const face = [simple[i], simple[i + 1], simple[i + 2]].map(v => {
      if (!placed.has(v)) {
        const r = m.C[v * 4], g = m.C[v * 4 + 1], [x, y, z] = m.P.subarray(v * 3, v * 3 + 3), [nx, ny, nz] = m.N.subarray(v * 3, v * 3 + 3);
        const wrist = group == 'Forearms' ? clamp((y / 1e4 - .87) / .06) : 1;                    // from the wrist down the forearm muscles are only tendons
        const muscle = bone ? 0 : clamp((r - g) / r * 1.15) * wrist, shade = Math.min(1, lighter * r / (brightest[0] * (1 - muscle) + brightest[1] * muscle));
        placed.set(v, corners.length); corners.push([sign * x, y, z, sign * nx, ny, nz, part, Math.round(muscle * 255), Math.round(shade * 255)]);
      }
      return placed.get(v);
    });
    if (mirror) face.reverse();
    (m.side == 'midline' ? middle : left).push(...face);
  }
}
if (corners.length > 65535) throw Error('too many corners for 16 bit numbers');
/* names of muscles that can't be seen are left out */
const shows = NAMES.map((_, i) => corners.some(c => c[6] == i + 1)), number = [0]; shows.forEach((s, i) => number[i + 1] = s ? Math.max(...number) + 1 : 0);
const parts = NAMES.filter((_, i) => shows[i]).map(n => [n[0], n[1]]);
console.log('no name:', [...unnamed].join(', '), '| not visible:', NAMES.filter((_, i) => !shows[i]).map(n => n[0]).join(', '));

const header = Buffer.from(JSON.stringify({ v: corners.length, m: left.length, c: middle.length, parts })), padded = Math.ceil(header.length / 4) * 4;
const out = Buffer.alloc(4 + padded + corners.length * 12 + (left.length + middle.length) * 2, 32); let o = 4 + padded;
out.writeUInt32LE(padded, 0); header.copy(out, 4);
for (const [x, y, z, nx, ny, nz, part, muscle, shade] of corners) {
  out.writeInt16LE(x, o); out.writeInt16LE(y, o + 2); out.writeInt16LE(z, o + 4); out.writeUInt8(number[part], o + 6); out.writeUInt8(muscle, o + 7);
  out.writeInt8(nx, o + 8); out.writeInt8(ny, o + 9); out.writeInt8(nz, o + 10); out.writeUInt8(shade, o + 11); o += 12;
}
for (const i of [...left, ...middle]) { out.writeUInt16LE(i, o); o += 2; }
for (const name of ['(no name)', ...parts.map(p => p[0])]) if (behind[name]) console.log(name.padEnd(32), Object.entries(behind[name]).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
fs.writeFileSync(target, out); console.log(target, corners.length, 'corners,', (left.length + middle.length) / 3, 'triangles,', out.length >> 10, 'KB');
