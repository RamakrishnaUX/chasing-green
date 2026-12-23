import * as THREE from 'three';
import { makeSpray, makeRainbow } from './falls.js';
import { createWaterMaterial, createRiverMaterial, riverGeometry, surfaceUniforms, TABLE_NOISE } from './materials.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildChurch, buildSkaftafell, lump } from './landmarks_more.js';
import { HD } from './hd.js';
import { buildHvitserkur, buildGatklettur, buildDimmuborgir } from './nature.js';
import { archMats, Batch, frame as aframe, addRoof, addGables, addWindow, budirChurch, streetHouse, lmGlass, SKIP } from './archkit.js';

// The bank round a hot pool: turf and earth in the land's own shader, from just under the water at an
// uneven edge, over a low lip, down into the ground wherever the ground is there. (It was a stone
// disc with the pool on top.) The way up it is Landmarks.rimAt.
export function poolBank(kit, cx, cz, r, wy) {
  const SEG = 96, rows = [[-0.9, -0.7], [-0.15, -0.12], [0.35, 0.1], [0.9, 0.02], [1.8, -0.5], [3.2, null], [5, null]], pos = [], col = [], idx = [];
  const ph = [kit.rand() * 6, kit.rand() * 6, kit.rand() * 6];
  rows.forEach(([d, h], j) => {
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2, w = Math.sin(a * 3 + ph[0]) * 0.28 + Math.sin(a * 7 + ph[1]) * 0.16 + Math.sin(a * 13 + ph[2]) * 0.08;
      const R = r + d + w * (j < 4 ? 1 : 1.6), x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R, gr = kit.ground(x, z);
      const y = h == null ? (j === rows.length - 1 ? gr - 0.5 : Math.min(gr + 0.12, wy - 0.3)) : wy + h + (j > 0 && j < 4 ? w * 0.12 : 0);
      pos.push(x, j >= 4 && h != null ? Math.max(y, gr + 0.05) : y, z);
      col.push(0, j < 3 ? 0.8 : 0.15 + 0.25 * Math.max(0, w), 0); // mossy dark rock at the water, turf outside
    }
  });
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < SEG; i++) { const a = j * (SEG + 1) + i, b = a + SEG + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = M(geo, kit.rockMaterial());
  m.userData.keepShape = true;
  return m;
}
// Stones set along the water's edge, uneven in size and spacing, some half in the water.
export function poolStones(kit, cx, cz, r, wy) {
  const out = [];
  for (let a = 0; a < Math.PI * 2;) {
    const s = 0.22 + Math.pow(kit.rand(), 2) * 0.6, R = r + 0.15 + (kit.rand() - 0.4) * 0.7;
    if (kit.rand() < 0.75) {
      const g = new THREE.IcosahedronGeometry(s, 2), p = g.attributes.position, k = kit.rand() * 9;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i) / s, y = p.getY(i) / s, z = p.getZ(i) / s, n = 1 + 0.16 * Math.sin(x * 3.1 + k) * Math.sin(z * 2.7 + k * 2) + 0.08 * Math.sin(y * 6 + x * 4 + k); p.setXYZ(i, x * n * s * 1.25, y * n * s * 0.7, z * n * s); }
      g.computeVertexNormals(); g.rotateY(kit.rand() * 6);
      g.translate(cx + Math.cos(a) * R, wy + 0.02 + (kit.rand() - 0.5) * 0.12, cz + Math.sin(a) * R);
      out.push(g);
    }
    a += (s * 2.1 + kit.rand() * 0.5) / r;
  }
  return mergeGeometries(out);
}


// Generic builders, chosen by a landmark's `model` field, with `params` for the details.
const std = (color, rough = 0.85, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
function M(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; }
// Hásteinsvöllur's pitch: mown stripes and the markings, on a canvas spanning the turf (TW across
// by TL along, metres), the pitch (W by L) in the middle. Canvas x runs across, y along.
function pitchTexture(TW, TL, W, L) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1536;
  const g = c.getContext('2d'), sx = c.width / TW, sy = c.height / TL;
  const x0 = (TW - W) / 2, z0 = (TL - L) / 2;
  const X = (u) => (x0 + u) * sx, Y = (v) => (z0 + v) * sy;
  g.fillStyle = '#4b7429'; g.fillRect(0, 0, c.width, c.height);
  // Stripes across the pitch where the mower turned, and a fine speckle so it reads as grass.
  const n = 14;
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#467026' : '#578532'; g.fillRect(X(-1), Y((i * L) / n), (W + 2) * sx, (L / n) * sy + 1); }
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 14000; i++) { const l = rnd() < 0.5 ? 255 : 0; g.fillStyle = `rgba(${l},${l},${l * 0.8},0.05)`; g.fillRect(rnd() * c.width, rnd() * c.height, 2, 3); }
  // Markings: 12 cm white lines.
  g.strokeStyle = '#f3f5ee'; g.fillStyle = '#f3f5ee'; g.lineWidth = 0.14 * sx;
  const rect = (u, v, w, l) => g.strokeRect(X(u), Y(v), w * sx, l * sy);
  const arc = (u, v, r, a0, a1) => { g.beginPath(); g.ellipse(X(u), Y(v), r * sx, r * sy, 0, a0, a1); g.stroke(); };
  const spot = (u, v) => { g.beginPath(); g.ellipse(X(u), Y(v), 0.2 * sx, 0.2 * sy, 0, 0, Math.PI * 2); g.fill(); };
  rect(0, 0, W, L);
  g.beginPath(); g.moveTo(X(0), Y(L / 2)); g.lineTo(X(W), Y(L / 2)); g.stroke();
  arc(W / 2, L / 2, 9.15, 0, Math.PI * 2); spot(W / 2, L / 2);
  const a = Math.acos(5.5 / 9.15);
  for (const end of [0, 1]) {
    const v = end ? L : 0, d = end ? -1 : 1;
    rect((W - 40.32) / 2, end ? L - 16.5 : 0, 40.32, 16.5);
    rect((W - 18.32) / 2, end ? L - 5.5 : 0, 18.32, 5.5);
    spot(W / 2, v + d * 11);
    // The arc of the penalty area: the part of the 9.15 m circle round the spot outside the box.
    if (end) arc(W / 2, L - 11, 9.15, -Math.PI / 2 - a, -Math.PI / 2 + a);
    else arc(W / 2, 11, 9.15, Math.PI / 2 - a, Math.PI / 2 + a);
  }
  for (const [u, v, a0] of [[0, 0, 0], [W, 0, Math.PI / 2], [W, L, Math.PI], [0, L, -Math.PI / 2]]) arc(u, v, 1, a0, a0 + Math.PI / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// A crag: a rounded block (between a box and a ball) roughened by noise, flat underneath, its
// base at y = 0. sx, sy, sz: half-width, height, half-depth. In the terrain's rock and grass.
function crag(rand, sx, sy, sz) {
  const geo = new THREE.IcosahedronGeometry(1, 4), p = geo.attributes.position, k = Array.from({ length: 6 }, () => rand() * 6);
  const sp = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.55);
  for (let i = 0; i < p.count; i++) {
    let x = sp(p.getX(i)), y = p.getY(i), z = sp(p.getZ(i));
    const n = 1 + 0.13 * Math.sin(x * 3.1 + k[0]) * Math.sin(z * 2.7 + k[1]) + 0.08 * Math.sin(y * 6.3 + k[2]) * Math.sin(x * 4.4 + k[3]) + 0.04 * Math.sin(z * 9.1 + y * 7.7 + k[4]);
    y = y > 0 ? sp(y) * (0.92 + 0.08 * Math.sin(x * 2.2 + z * 1.7 + k[5])) : y * 0.1;
    p.setXYZ(i, x * n * sx, (y + 0.1) * sy, z * n * sz);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3), 3));
  geo.computeVertexNormals();
  return geo;
}
// A goal net: white twine on nothing, tiled.
function netTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(245,245,240,1)'; g.lineWidth = 2;
  for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(i * 16 + 1, 0); g.lineTo(i * 16 + 1, 128); g.moveTo(0, i * 16 + 1); g.lineTo(128, i * 16 + 1); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Mirror a non-indexed geometry front to back (z to -z), keeping its faces turned outward.
function mirrorZ(geo) {
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) p.setZ(i, -p.getZ(i));
  for (let i = 0; i < p.count; i += 3) {
    for (const A of [p, uv].filter(Boolean)) for (let k = 0; k < A.itemSize; k++) { const t = A.getComponent(i + 1, k); A.setComponent(i + 1, k, A.getComponent(i + 2, k)); A.setComponent(i + 2, k, t); }
  }
  geo.computeVertexNormals();
  return geo;
}

const RAINBOW = [0xe40303, 0xff8c00, 0xffed00, 0x008026, 0x24408e, 0x732982];

// Weathered aluminium for the plane wreck. u runs round the fuselage (0 = the side facing the
// road, 0.25 = the top), v runs from the tail cut (0) to the nose (1).
function wreckSkin(rand) {
  const W = 1024, H = 1024, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const X = (u) => u * W, Y = (v) => (1 - v) * H;
  g.fillStyle = '#b3b4af'; g.fillRect(0, 0, W, H);
  // Mottled oxidation.
  for (let i = 0; i < 900; i++) {
    const l = rand() < 0.5 ? 255 : 40;
    g.fillStyle = `rgba(${l},${l},${l - 6},${0.03 + rand() * 0.05})`;
    g.beginPath(); g.ellipse(rand() * W, rand() * H, 6 + rand() * 50, 4 + rand() * 30, rand() * 3, 0, Math.PI * 2); g.fill();
  }
  // Grime running down from the top towards the belly on both sides.
  for (let i = 0; i < 260; i++) {
    const v = rand(), from = 0.25 + (rand() - 0.5) * 0.08, dir = rand() < 0.5 ? -1 : 1, len = 0.05 + rand() * 0.2;
    const x0 = X(from), x1 = X(from + dir * len);
    const gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, 'rgba(60,58,52,0)'); gr.addColorStop(0.3, `rgba(60,58,52,${0.12 + rand() * 0.12})`); gr.addColorStop(1, 'rgba(60,58,52,0)');
    g.fillStyle = gr; g.fillRect(Math.min(x0, x1), Y(v), Math.abs(x1 - x0), 1 + rand() * 2.5);
  }
  // Panel seams: rings along the body and lines along it, some with a coppery tint.
  for (let v = 0.02; v < 1; v += 0.062) {
    g.fillStyle = rand() < 0.4 ? 'rgba(150,96,62,0.55)' : 'rgba(70,70,66,0.5)';
    g.fillRect(0, Y(v), W, 2);
    for (let u = 0; u < 1; u += 0.011) { g.fillStyle = 'rgba(60,60,56,0.55)'; g.fillRect(X(u), Y(v) + 5, 2, 2); }
  }
  for (let u = 0; u < 1; u += 1 / 14) {
    g.fillStyle = rand() < 0.4 ? 'rgba(150,96,62,0.45)' : 'rgba(70,70,66,0.45)';
    g.fillRect(X(u), 0, 2, H);
  }
  // Cabin windows on both sides and a round port up top.
  for (const u0 of [0.03, 0.47]) {
    for (const v of [0.2, 0.29, 0.38, 0.47, 0.56]) {
      g.fillStyle = '#d4d5d0'; g.fillRect(X(u0) - 4, Y(v) + 4, X(0.052) + 8, -(0.03 * H) - 8);
      g.fillStyle = '#121312'; g.fillRect(X(u0), Y(v), X(0.052), -(0.03 * H));
    }
  }
  g.fillStyle = '#9a9b96'; g.beginPath(); g.arc(X(0.2), Y(0.36), 15, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2a2b29'; g.beginPath(); g.arc(X(0.2), Y(0.36), 10, 0, Math.PI * 2); g.fill();
  // Cockpit: ragged dark openings where the glass was.
  for (const [u, w] of [[0.12, 0.09], [0.29, 0.09]]) {
    g.fillStyle = '#111';
    g.beginPath();
    g.moveTo(X(u), Y(0.86));
    for (let k = 0; k <= 8; k++) g.lineTo(X(u + (w * k) / 8), Y(0.9 + rand() * 0.012));
    for (let k = 8; k >= 0; k--) g.lineTo(X(u + (w * k) / 8), Y(0.84 - rand() * 0.012));
    g.fill();
  }
  // Holes punched through the skin, mostly towards the nose, each in a small dent.
  for (let i = 0; i < 170; i++) {
    const v = 0.4 + Math.pow(rand(), 0.45) * 0.56, u = rand(), r = 1.2 + Math.pow(rand(), 4) * 7;
    g.fillStyle = 'rgba(70,68,62,0.45)'; g.beginPath(); g.ellipse(X(u), Y(v), r * 2.4, r * 1.8, rand() * 3, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#141414'; g.beginPath(); g.arc(X(u), Y(v), r, 0, Math.PI * 2); g.fill();
  }
  // Scratched names and doodles left by visitors.
  g.strokeStyle = 'rgba(235,235,230,0.35)'; g.lineWidth = 1.2;
  for (let i = 0; i < 60; i++) {
    let x = rand() * W, y = Y(0.15 + rand() * 0.7);
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (rand() - 0.3) * 14; y += (rand() - 0.5) * 10; g.lineTo(x, y); }
    g.stroke();
  }
  // Rust weeping from a few seams.
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${120 + rand() * 40},${70 + rand() * 20},40,${0.08 + rand() * 0.12})`;
    g.fillRect(rand() * W, rand() * H, 2 + rand() * 4, 10 + rand() * 40);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// A rainbow painted on the ground from (x0,z0) to (x1,z1), width w, following the terrain.
function rainbowStrip(kit, x0, z0, x1, z1, w = 5) {
  const g = new THREE.Group();
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(6, Math.round(L / 2)), dx = (x1 - x0) / L, dz = (z1 - z0) / L, nx = -dz, nz = dx;
  const mats = RAINBOW.map((c) => std(c, 0.75, 0, { polygonOffset: true, polygonOffsetFactor: -3 }));
  for (const m of mats) m.userData.noSnow = true; // swept: the colours are what people come for
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    for (let k = 0; k < 6; k++) {
      const off = (k - 2.5) * (w / 6);
      const ax = x0 + dx * L * t0 + nx * off, az = z0 + dz * L * t0 + nz * off;
      const bx = x0 + dx * L * t1 + nx * off, bz = z0 + dz * L * t1 + nz * off;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(w / 6, 0.08, L / n + 0.05), mats[k]);
      seg.position.set((ax + bx) / 2, (kit.ground(ax, az) + kit.ground(bx, bz)) / 2 + 0.14, (az + bz) / 2);
      // Turned along the street first, then tilted with the slope (in the other order each piece
      // tipped the wrong way on a hill, a row of steps).
      seg.rotation.order = 'YXZ';
      seg.rotation.y = Math.atan2(dx, dz);
      seg.rotation.x = Math.atan2(kit.ground(ax, az) - kit.ground(bx, bz), L / n);
      seg.receiveShadow = true;
      g.add(seg);
    }
  }
  return g;
}


// ---------- Detailed wooden churches ----------
const glowMat = (kit) => { const m = std(0x2a2416, 0.4, 0, { emissive: 0xffc46b, emissiveIntensity: 0 }); kit.nightLit(m, 1.3); return m; };
// Painted lap-board cladding over a w x h x d box (the shared timber material, archkit.js).
function siding(w, h, d, color) {
  const g = new THREE.Group(), B = new Batch();
  B.box(archMats().board, new THREE.Matrix4(), 0, h / 2, 0, w + 0.03, h, d + 0.03, color, { skip: SKIP.ny | SKIP.py });
  B.flush(g);
  return g;
}
// Arched window: white frame, dark glass that glows at night.
function archWindow(kit, w, h, frame, glass) {
  const g = new THREE.Group();
  const f = new THREE.Shape(); f.moveTo(-w / 2, 0); f.lineTo(w / 2, 0); f.lineTo(w / 2, h - w / 2); f.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); f.closePath();
  const inner = new THREE.Path(); const iw = w - 0.14, ih = h - 0.07; inner.moveTo(-iw / 2, 0.07); inner.lineTo(iw / 2, 0.07); inner.lineTo(iw / 2, ih - iw / 2); inner.absarc(0, ih - iw / 2, iw / 2, 0, Math.PI, true); inner.closePath();
  f.holes.push(inner);
  g.add(M(new THREE.ExtrudeGeometry(f, { depth: 0.08, bevelEnabled: false }), frame));
  g.add(M(new THREE.ExtrudeGeometry(new THREE.Shape(inner.getPoints(16)), { depth: 0.04, bevelEnabled: false }), glass, 0, 0, 0.02));
  // Glazing bars.
  g.add(M(new THREE.BoxGeometry(0.03, h - 0.1, 0.02), frame, 0, (h - 0.1) / 2 + 0.05, 0.08));
  g.add(M(new THREE.BoxGeometry(iw, 0.03, 0.02), frame, 0, h * 0.45, 0.08));
  return g;
}

function buildSeydisChurch(kit) {
  const g = new THREE.Group();
  const blue = 0xaccbe6, trimW = std(0xf4f7fa, 0.6), roofM = std(0x9fb4c6, 0.45, 0.4), stepM = std(0x7d8084, 0.9), glass = glowMat(kit), wood = std(0x6b3418, 0.6);
  const W = 7.2, D = 12, H = 5.2;
  const nave = M(new THREE.BoxGeometry(W, H, D), std(blue, 0.8), 0, H / 2, -2); nave.userData.solid = true; g.add(nave);
  const sid = siding(W, H, D, blue); sid.position.set(0, 0, -2); g.add(sid);
  for (const sx of [-1, 1]) for (const z of [-7, -2, 3]) g.add(M(new THREE.BoxGeometry(0.16, H, 0.16), trimW, sx * W / 2, H / 2, z === 3 ? 4 : -8));
  // Roof with white eaves.
  const s = new THREE.Shape(); s.moveTo(-W / 2 - 0.35, 0); s.lineTo(W / 2 + 0.35, 0); s.lineTo(0, 2.6); s.closePath();
  const r = new THREE.ExtrudeGeometry(s, { depth: D + 0.6, bevelEnabled: false }); r.translate(0, 0, -(D + 0.6) / 2);
  void r; void roofM;
  {
    // Corrugated roof with white fascia, barge boards and gutters, and board gables.
    const B = new Batch(), F = aframe(null, 0, 0, -2), Ma = archMats();
    addGables(B, Ma.board, F, W + 0.03, D + 0.03, H, 2.6, blue);
    addRoof(B, Ma, F, { w: W, d: D, y0: H, r: 2.6, ov: 0.35, gov: 0.3, roof: 0x7f93a6, trim: 0xf4f7fa, gutter: 0xf4f7fa });
    B.flush(g);
  }
  // Side annex, as in the photos.
  const annex = M(new THREE.BoxGeometry(2.6, 3.6, 7), std(blue, 0.8), -W / 2 - 1.3, 1.8, -3); annex.userData.solid = true; g.add(annex);
  g.add(M(new THREE.BoxGeometry(2.9, 0.2, 7.3), std(0x9fb4c6, 0.45, 0.4), -W / 2 - 1.3, 3.65, -3));
  // Front: arched door with a white surround, the big fan window above, arched windows beside.
  const door = archWindow(kit, 1.5, 2.6, trimW, wood); door.position.set(0, 0.9, 4.05); g.add(door);
  g.add(M(new THREE.BoxGeometry(2.4, 0.18, 0.35), trimW, 0, 3.7, 4.2));
  for (const sx of [-1, 1]) { const w = archWindow(kit, 0.75, 1.7, trimW, glass); w.position.set(sx * 2.4, 1.4, 4.02); g.add(w); }
  const fan = new THREE.Shape(); fan.absarc(0, 0, 1.3, 0, Math.PI, false); fan.closePath();
  g.add(M(new THREE.ExtrudeGeometry(fan, { depth: 0.06, bevelEnabled: false }), trimW, 0, 4.1, 4.02));
  const fanIn = new THREE.Shape(); fanIn.absarc(0, 0, 1.18, 0, Math.PI, false); fanIn.closePath();
  g.add(M(new THREE.ExtrudeGeometry(fanIn, { depth: 0.04, bevelEnabled: false }), glass, 0, 4.1, 4.06));
  for (let k = 0; k < 5; k++) { const a = (k / 4) * Math.PI; const bar = M(new THREE.BoxGeometry(0.04, 1.18, 0.02), trimW, Math.cos(a) * 0.59, 4.1 + Math.sin(a) * 0.59, 4.1); bar.rotation.z = a - Math.PI / 2; g.add(bar); }
  // Side windows.
  for (const sx of [-1, 1]) for (const z of [-6.2, -3.6, -1]) { const w = archWindow(kit, 0.8, 1.8, trimW, glass); w.position.set(sx * (W / 2 + 0.02), 1.6, z); w.rotation.y = sx * Math.PI / 2; g.add(w); }
  // Tower on the front, with an arched window, a small round window, the steeple and the cross.
  const TW = 3.1, TH = 9.5;
  const tower = M(new THREE.BoxGeometry(TW, TH, TW), std(blue, 0.8), 0, TH / 2, 2.4); tower.userData.solid = true; g.add(tower);
  const tsid = siding(TW, TH, TW, blue); tsid.position.set(0, 0, 2.4); g.add(tsid);
  for (const sx of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.16, TH, 0.16), trimW, sx * TW / 2, TH / 2, 2.4 + TW / 2));
  const tw = archWindow(kit, 0.8, 1.6, trimW, glass); tw.position.set(0, 6.4, 2.4 + TW / 2 + 0.02); g.add(tw);
  g.add(M(new THREE.TorusGeometry(0.32, 0.05, 8, 20), trimW, 0, 8.7, 2.4 + TW / 2 + 0.03));
  g.add(M(new THREE.CircleGeometry(0.3, 20), glass, 0, 8.7, 2.4 + TW / 2 + 0.04));
  g.add(M(new THREE.BoxGeometry(TW + 0.6, 0.3, TW + 0.6), trimW, 0, TH + 0.1, 2.4));
  const steeple = M(new THREE.ConeGeometry(TW * 0.72, 6.5, 8), std(0x9fb4c6, 0.5, 0.3), 0, TH + 3.4, 2.4); steeple.rotation.y = Math.PI / 8; g.add(steeple);
  const gold = std(0xd8b84a, 0.3, 0.8);
  g.add(M(new THREE.BoxGeometry(0.08, 1.1, 0.08), gold, 0, TH + 7.1, 2.4)); g.add(M(new THREE.BoxGeometry(0.6, 0.08, 0.08), gold, 0, TH + 7.3, 2.4));
  // Steps and the white railing ramp.
  for (let i = 0; i < 5; i++) g.add(M(new THREE.BoxGeometry(5.5 - i * 0.2, 0.22, 0.5), stepM, 0, 0.11 + i * 0.22, 5.4 - i * 0.5 + 1.2));
  const rail = std(0xf4f7fa, 0.5, 0.5);
  for (const [x, z, h] of [[3.2, 6.4, 1.0], [3.2, 4.4, 1.2], [3.2, 2.4, 1.2]]) g.add(M(new THREE.CylinderGeometry(0.03, 0.03, h, 6), rail, x, h / 2, z));
  g.add(M(new THREE.BoxGeometry(0.05, 0.05, 4.2), rail, 3.2, 1.1, 4.4));
  return g;
}

function buildBudaChurch(kit) {
  const g = new THREE.Group();
  const trimW = std(0xf2f2ee, 0.6), stoneM = std(0x3a3b3d, 0.8);
  budirChurch(kit, g);
  // White grave crosses and a few dark headstones in the churchyard.
  for (let i = 0; i < 9; i++) {
    const x = -10.5 + (i % 3) * 2.0 + kit.rand() * 0.5, z = -7 + Math.floor(i / 3) * 2.6 + kit.rand() * 0.5, y = kit.ground(x, z);
    if (i % 3 === 1) { g.add(M(new THREE.BoxGeometry(0.5, 0.7, 0.12), stoneM, x, y + 0.3, z)); continue; }
    g.add(M(new THREE.BoxGeometry(0.07, 0.9, 0.07), trimW, x, y + 0.4, z));
    g.add(M(new THREE.BoxGeometry(0.45, 0.07, 0.07), trimW, x, y + 0.65, z));
  }
  // Lava-rock wall around the graveyard, with a little white gate.
  const lava = std(0x242426, 0.95);
  const R = 12;
  for (let i = 0; i < 44; i++) {
    const t = (i / 44) * Math.PI * 2;
    if (t > 1.3 && t < 1.85) continue; // gap for the gate
    const x = Math.cos(t) * R * 1.25, z = Math.sin(t) * R - 1;
    g.add(M(lump(0.9 + kit.rand() * 0.6, kit.rand, 0.6), lava, x, kit.ground(x, z) + 0.4, z));
  }
  const gx = Math.cos(1.57) * R * 1.25, gz = Math.sin(1.57) * R - 1, gy = kit.ground(gx, gz);
  for (const sx of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.16, 2.2, 0.16), trimW, gx + sx * 1.3, gy + 1.1, gz));
  g.add(M(new THREE.BoxGeometry(2.9, 0.16, 0.2), trimW, gx, gy + 2.3, gz));
  const gp = new THREE.Shape(); gp.moveTo(-1.5, 0); gp.lineTo(1.5, 0); gp.lineTo(0, 0.5); gp.closePath();
  g.add(M(new THREE.ExtrudeGeometry(gp, { depth: 0.2, bevelEnabled: false }), trimW, gx, gy + 2.4, gz - 0.1));
  return g;
}

// Painted cobbles in colour rows, like Seyðisfjörður's street: little bricks with dark gaps.
function cobbleRainbow(kit, x0, z0, x1, z1, w = 4.4) {
  const L = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L, nx = -dz, nz = dx;
  const rowH = 0.42, cols = Math.round(w / 0.5), rows = Math.floor(L / rowH);
  const geo = new THREE.BoxGeometry(0.46, 0.06, 0.36);
  const inst = new THREE.InstancedMesh(geo, std(0xffffff, 0.7, 0, { polygonOffset: true, polygonOffsetFactor: -3 }), rows * cols);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
  const rot = Math.atan2(dx, dz);
  q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
  let n = 0;
  for (let r = 0; r < rows; r++) {
    const col = RAINBOW[r % RAINBOW.length];
    for (let k = 0; k < cols; k++) {
      const off = (k - (cols - 1) / 2) * 0.5 + (r % 2 ? 0.12 : -0.12);
      const t = (r + 0.5) * rowH;
      const x = x0 + dx * t + nx * off, z = z0 + dz * t + nz * off;
      v.set(x, kit.ground(x, z) + 0.16, z);
      m4.compose(v, q, sc); inst.setMatrixAt(n, m4);
      inst.setColorAt(n, c.set(col).multiplyScalar(0.85 + kit.rand() * 0.25)); n++;
    }
  }
  inst.material.userData.noSnow = true; // swept, like Laugavegur's
  inst.count = n; inst.receiveShadow = true;
  return inst;
}
function lamp(kit, x, z) {
  const g = new THREE.Group();
  const pole = std(0x3a3d42, 0.5, 0.6), bulb = std(0x332200, 0.3, 0, { emissive: 0xffe2a8, emissiveIntensity: 0 });
  kit.nightLit(bulb, 2.5);
  const y = kit.ground(x, z);
  g.add(M(new THREE.CylinderGeometry(0.06, 0.09, 5, 8), pole, x, y + 2.5, z));
  const arm = M(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), pole, x + 0.6, y + 5.1, z); arm.rotation.z = Math.PI / 2 + 0.25; g.add(arm);
  g.add(M(new THREE.SphereGeometry(0.16, 10, 8), bulb, x + 1.25, y + 5.0, z));
  return g;
}
export function timberHouse(kit, x, z, { w = 7, d = 8, h = 6, wall = 0x1e1f22, roof = 0x8a8f94 } = {}) {
  // A real house now (archkit.js): cladding, roof, windows, door and steps facing the street.
  return streetHouse(kit, x, z, { w, d, h, wall, roof, face: x < 0 ? 1 : -1 });
}
export const EXTRA = {
  // Seyðisfjarðarkirkja: pale blue church, rainbow street leading to its door.
  rainbowChurch(kit) {
    const g = new THREE.Group();
    g.add(buildSeydisChurch(kit));
    // The painted street runs from the road straight to the church steps.
    // The painted street is the last stretch of the drive: gravel from the road end up to the steps.
    g.add(cobbleRainbow(kit, 0, 46, 0, 8.4, 4.4));
    // Houses along the street: black timber with white windows, a red one, a white one with a blue roof.
    g.add(timberHouse(kit, -13, 38, { w: 6.5, d: 9, h: 6.2, wall: 0x1e1f22, roof: 0x8a8f94 }));
    g.add(timberHouse(kit, 13, 34, { w: 6, d: 8, h: 5.6, wall: 0xa83226, roof: 0x9a9fa4 }));
    g.add(timberHouse(kit, -13, 24, { w: 5.5, d: 7, h: 3.6, wall: 0xf1efe8, roof: 0x3f7cc0, windows: 4 }));
    g.add(timberHouse(kit, -13, 12, { w: 5, d: 6, h: 3.4, wall: 0xd9a441, roof: 0x3a3d42, windows: 4 }));
    g.add(timberHouse(kit, 13, 20, { w: 5.5, d: 6.5, h: 3.4, wall: 0xe8e2d3, roof: 0x55595d, windows: 4 }));
    for (const [x, z] of [[-7, 42], [7, 30], [-7, 18]]) g.add(lamp(kit, x, z));
    // String lights across the street.
    const bulbs = std(0x332200, 0.3, 0, { emissive: 0xfff0c0, emissiveIntensity: 0 }); kit.nightLit(bulbs, 2);
    for (const z of [36, 24]) {
      const y = kit.ground(0, z) + 5.6;
      g.add(M(new THREE.BoxGeometry(18, 0.02, 0.02), std(0x222, 0.8), 0, y, z));
      for (let k = -8; k <= 8; k++) g.add(M(new THREE.SphereGeometry(0.07, 6, 5), bulbs, k * 1.1, y - 0.12 - Math.abs(k) * 0.02, z));
    }
    // Trees around the church lawn.
    for (const [x, z] of [[-7, 2], [-9, -4], [8, 1], [9, -6], [-5, -11]]) kit.plant(x, z, 'birch', 0.75 + kit.rand() * 0.3);
    return g;
  },
  rainbowStreet(kit) {
    const g = new THREE.Group();
    g.add(rainbowStrip(kit, 0, 34, 0, -6, 4.5));
    // Shops along the street: two-storey corrugated-iron houses with shop fronts and sign boards.
    for (const [x, z, c, r] of [[-11, 26, 0xe9d8a6, 0xa3281e], [11, 22, 0xb8d8e6, 0x3b3f44], [-11, 14, 0xd98c8c, 0x3b3f44], [11, 10, 0xe8e2d3, 0x2f6d4a], [-11, 2, 0x8fb9a8, 0xa3281e]]) {
      g.add(streetHouse(kit, x, z, { w: 5, d: 6, h: 5.6, wall: c, roof: r, face: x < 0 ? 1 : -1, shop: true }));
    }
    return g;
  },

  falls(kit, p = {}) {
    const g = new THREE.Group();
    const tiers = p.tiers || 1, fan = p.fan || 1;
    let mists = [];
    for (let t = 0; t < tiers; t++) {
      const k = tiers - 1 - t; // 0 at the bottom tier
      const w = p.width * (1 + (fan - 1) * (k / Math.max(1, tiers - 1)));
      const f = kit.makeWaterfall({ width: w, height: p.height / tiers, walkBehind: !!p.walkBehind, cliffWidth: p.cliffWidth ? p.cliffWidth * (1 + 0.4 * k) : undefined });
      f.group.position.set(0, (p.height / tiers) * (tiers - 1 - k), -k * 12);
      g.add(f.group); mists.push(...f.mists);
    }
    kit.mists(mists);
    if (p.canyon) {
      // A deep slot in front of the falls, with the river at the bottom.
      for (const side of [-1, 1]) { const w = kit.rockBox(10, 26, 18); w.position.set(side * 10, 13 - 26, 9); w.userData.collide = true; g.add(w); }
    }
    if (p.springs) {
      // Hraunfossar: a long line of little springs seeping out of the lava edge.
      const mat = createRiverMaterial({ shallow: [0.5, 0.78, 0.82], deep: [0.15, 0.45, 0.5], speed: 1.2 });
      for (let i = 0; i < 9; i++) {
        const x = -32 + i * 7.5, pts = [];
        for (let k = 0; k <= 4; k++) pts.push({ x: x + Math.sin(k) * 0.4, y: 5.4 - k * 1.2, z: 0.3 + k * 0.6 });
        g.add(M(riverGeometry(pts, 1.4), mat));
      }
    }
    return g;
  },
  glacier(kit) { return buildSkaftafell(kit, 0.7); },

  // Dynjandi: not a sheer drop but a broad hillside of basalt ledges, one lava flow laid on the
  // next, and the river spreading down it like a bridal veil: about 30 m wide at the lip and 60 m
  // at the foot over a 100 m fall (here about half that), white on every ledge. Above, the river
  // runs in from the plateau; below, a pool. The hillside is one terraced surface, the same
  // basalt bands running right across it, so it reads as layered rock with moss and grass (or
  // snow) on each shelf; it is solid ground (solids.js), climbable on foot, its risers walls.
  dynjandi(kit) {
    const g = new THREE.Group(), rand = kit.rand;
    const zTop = -42, zFoot = -6, wTop = 15, wBot = 31;
    let base = 0;
    for (let x = -16; x <= 16; x += 4) base = Math.max(base, kit.ground(x, zFoot + 1), kit.ground(x, zFoot + 4));
    const H = 48 + base;
    // The profile down the middle, lip to foot: a riser (steep, a little undercut look) then a
    // shelf, step after step. Riser heights and shelf depths vary, as real lava layers do.
    const STEPS = 28, rh = [], sd = [], sw = [], sx = [];
    for (let i = 0; i < STEPS; i++) {
      const t = i / (STEPS - 1);
      rh.push((1.35 - 0.6 * t) * (0.5 + rand())); sd.push((0.5 + 0.9 * t) * (0.4 + rand() * 1.2));
      sw.push(1 + (rand() - 0.5) * 0.18); sx.push((rand() - 0.5) * 1.6); // each ledge spills a little wider or narrower, a little off line
    }
    const rs = rh.reduce((a, b) => a + b, 0), ss = sd.reduce((a, b) => a + b, 0);
    const run = zFoot - zTop - 0.25 * (H - base); // run left for the shelves
    const prof = [{ z: zTop, y: H, v: 1, lip: true }];
    let z = zTop, y = H;
    for (let i = 0; i < STEPS; i++) {
      const h = (rh[i] / rs) * (H - base), d = (sd[i] / ss) * run;
      z += h * 0.25; y -= h; prof.push({ z, y, v: 0.3 });
      z += d * 0.5; y -= d * 0.04; prof.push({ z, y, v: 0.12 });
      z += d * 0.5; y -= d * 0.04; prof.push({ z, y: i === STEPS - 1 ? 0 : y, v: 0, lip: i < STEPS - 1 });
    }
    prof[prof.length - 1].y = base;
    for (const p of prof) if (p.y < base) p.y = base;
    const yAt = (zz) => { // the profile's height at zz (between zTop and zFoot)
      if (zz <= zTop) return H;
      for (let i = 1; i < prof.length; i++) if (zz <= prof[i].z) { const a = prof[i - 1], b = prof[i]; return a.y + (b.y - a.y) * (zz - a.z) / (b.z - a.z || 1); }
      return 0;
    };
    const widthAt = (zz) => { const t = THREE.MathUtils.clamp((zz - zTop) / (zFoot - zTop), 0, 1); return wTop + (wBot - wTop) * Math.pow(t, 0.85); };
    const nz = (x, k) => Math.sin(x * 0.045 + k) * 0.6 + Math.sin(x * 0.13 + k * 2.1) * 0.3 + Math.sin(x * 0.31 + k * 3.7) * 0.1;
    // A ledge's edge is never a ruled line: it wanders up and down across the face (rock and water alike).
    const J = (x, i) => i <= 0 ? 0 : (nz(x * 2.2 + i * 17, i * 1.7) * 0.55 + nz(x * 5.3 - i * 7, i) * 0.2);

    // The hillside. Rows follow the profile (so every ledge is crisp); columns run across it. The
    // front wanders back and forth along the hill, and the plateau rolls a little away from the river.
    const rows = [];
    for (let zz = -200; zz < zTop - 1; zz += 6) rows.push({ z: zz, plateau: true });
    prof.forEach((p, i) => rows.push({ z: p.z, y: p.y, i }));
    for (const dz of [2.5, 6, 10]) rows.push({ z: zFoot + dz, foot: dz });
    const xs = [];
    for (let x = -176; x <= 176; x += x > -40 && x < 40 ? 2 : 4) xs.push(x);
    const pos = [], col = [], idx = [];
    for (const r of rows) for (const x of xs) {
      const ax = Math.abs(x), shift = nz(x, 1.3) * 5 * THREE.MathUtils.smoothstep(ax, 10, 40);
      const zz = r.z + shift;
      let yy;
      if (r.plateau) {
        // Behind the lip the land keeps climbing in rounded shoulders, except along the river.
        const away = zTop - r.z, side = THREE.MathUtils.smoothstep(ax, 9, 30);
        yy = H + away * 0.04 + (away * 0.12 + Math.min(away, 60) * 0.05) * side + nz(x * 0.8 + r.z * 0.6, 4.2) * 5 * THREE.MathUtils.smoothstep(ax, 10, 30);
      }
      else if (r.foot) yy = base - r.foot * 0.6;
      else yy = r.y + J(x, r.i);
      // The water's channel is worn a little into the face; the ribs either side stand proud.
      if (!r.plateau && !r.foot) {
        const hw = widthAt(r.z) / 2;
        yy += ax < hw ? -0.45 * (1 - ax / hw) : 0.5 * Math.exp(-((ax - hw - 3) ** 2) / 10);
        // Away from the river the ledges come and go: buried here under scree and turf, standing
        // clear there, with hollows and spurs running down across them.
        const t = THREE.MathUtils.clamp((r.z - zTop) / (zFoot - zTop), 0, 1), out = THREE.MathUtils.smoothstep(ax, hw + 2, hw + 12);
        const bury = THREE.MathUtils.smoothstep(Math.sin(x * 0.09 + t * 5.1 + 1.7) + Math.sin(x * 0.21 - t * 9.3) * 0.7 + Math.sin(t * 17 + x * 0.05) * 0.5, -0.7, 0.8);
        yy += (H + (base - H) * t - yy) * bury * out * 0.9 + (nz(x * 1.7, 6.1) * 1.8 + nz(x * 4.3, 2.4) * 0.7) * out * Math.sin(Math.PI * t);
      }
      // The hill slumps away to the sides and behind, down into the land.
      const fade = (1 - THREE.MathUtils.smoothstep(ax + nz(r.z, 2) * 20, 70, 170)) * THREE.MathUtils.smoothstep(r.z + nz(x, 5) * 15, -200, -150);
      yy = -6 + (yy + 6) * fade;
      // Dark, wet rock under the water and close beside it.
      pos.push(x, yy, zz); col.push(r.plateau || r.foot ? 0 : 0.85 * (1 - THREE.MathUtils.smoothstep(ax, widthAt(r.z) / 2 - 0.5, widthAt(r.z) / 2 + 3)), 0, 0);
    }
    const C = xs.length;
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < C - 1; i++) {
      const a = j * C + i, b = a + 1, c = a + C, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    hg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    hg.setIndex(idx); hg.computeVertexNormals();
    const hill = new THREE.Mesh(hg, kit.rockMaterial()); hill.receiveShadow = true; hill.castShadow = true;
    hill.userData.keepShape = true; // the weathering pass (hd.js naturalize) pushed it out through its own water
    g.add(hill);

    // One sheet laid on the hillside itself, column by column, so it bends over every ledge as the rock
    // does: it breaks into white strands down each riser and spreads thin and glassy over each shelf,
    // ragged at its edges. (It was a stack of flat slats hanging in front of the hill.)
    {
      // It uses the hillside's own points, lifted a hand's breadth, so rock never shows through it.
      const P = [], U = [], A = [], I = [], cols = xs.map((x, i) => i).filter((i) => Math.abs(xs[i]) <= wBot / 2 + 4), C1 = cols.length, first = rows.findIndex((r) => r.i === 0);
      let run = 0;
      prof.forEach((p, i) => {
        if (i) run += Math.hypot(p.z - prof[i - 1].z, p.y - prof[i - 1].y);
        const st = Math.max(0, Math.min(STEPS - 1, Math.floor((i - 1) / 3)));
        for (const c of cols) {
          const k = ((first + i) * xs.length + c) * 3, x = xs[c], hw = widthAt(p.z) / 2 * sw[st];
          P.push(pos[k], pos[k + 1] + 0.14, pos[k + 2] + 0.14);
          // Each ledge gathers the water and lets it go again a little to one side.
          U.push((x - sx[st] * 0.5) * (wTop / 2) / hw * 1.35 + Math.sin(st * 2.4) * 0.3, run);
          A.push(i % 3 === 1 ? 1 : i % 3 === 0 ? 0.85 : 0.45, 1.04 - Math.abs(x - sx[st] * 0.5) / hw);
        }
      });
      for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < C1 - 1; k++) { const a = i * C1 + k, b = a + C1; I.push(a, b, a + 1, a + 1, b, b + 1); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      geo.setAttribute('aRun', new THREE.Float32BufferAttribute(U, 2));
      geo.setAttribute('aFall', new THREE.Float32BufferAttribute(A, 2));
      geo.setIndex(I); geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = surfaceUniforms.uTime; sh.uniforms.uNoiseTex = surfaceUniforms.uNoiseTex;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRun; attribute vec2 aFall; varying vec2 vRun; varying vec2 vFall;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRun = aRun; vFall = aFall;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vRun; varying vec2 vFall; uniform float uTime;\n${TABLE_NOISE}`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            {
              // Strands part and join on the way down (slow, fixed to the rock); foam slides down them.
              vec2 w = vec2(g_nt(vRun * vec2(0.35, 0.12)), g_nt(vRun * vec2(0.9, 0.25) + 5.0)) - 0.5;
              float x = vRun.x + w.x * 1.1 + w.y * 0.35;
              float strand = g_nt(vec2(x * 0.9, vRun.y * 0.05 + w.y)) * 0.5 + g_nt(vec2(x * 2.7 + 9.0, vRun.y * 0.13 + w.x)) * 0.5;
              float foam = g_nt(vec2(x * 4.0 + w.y * 3.0, vRun.y * 0.8 - uTime * 3.2)) * 0.6 + g_nt(vec2(x * 9.0, vRun.y * 1.9 - uTime * 4.6)) * 0.4;
              float cover = smoothstep(0.68, 0.42, strand);
              float edge = smoothstep(0.0, 0.16, vFall.y - (strand - 0.35) * 0.34);
              float white = mix(0.55 + 0.25 * foam, 0.74 + 0.26 * foam, vFall.x);
              diffuseColor.rgb = mix(vec3(0.34, 0.44, 0.48), vec3(0.93, 0.96, 0.98), white);
              diffuseColor.a = edge * mix(0.35, 1.0, cover) * mix(0.62 + 0.3 * foam, 0.97, vFall.x);
            }`);
      };
      mat.customProgramCacheKey = () => 'dynjandi-veil';
      const veil = new THREE.Mesh(geo, mat); veil.renderOrder = 2; veil.receiveShadow = true; veil.userData.notGround = true; g.add(veil);
    }

    // The river on the plateau, running in to the lip.
    const rpts = [];
    for (let zz = -112; zz <= zTop + 0.5; zz += 3) rpts.push({ x: Math.sin(zz * 0.05) * 3 * THREE.MathUtils.smoothstep(-zz, -zTop, -zTop + 25), y: H + (zTop - zz) * 0.04 - 0.1, z: zz });
    const rmat = createRiverMaterial({ shallow: [0.45, 0.62, 0.62], deep: [0.12, 0.3, 0.33], speed: 1.6 });
    const river = M(riverGeometry(rpts, 11), rmat); river.castShadow = false; river.renderOrder = 1; g.add(river);

    // At the foot: a pool, white water where the veil lands, and spray.
    const pg = new THREE.CircleGeometry(1, 40), pp = pg.attributes.position;
    for (let i = 1; i < pp.count; i++) { const a = Math.atan2(pp.getY(i), pp.getX(i)), r = 1 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 7 + 2); pp.setXY(i, Math.cos(a) * r * (wBot * 0.62 + 2), Math.sin(a) * r * 7); }
    let py = base; for (let x = -18; x <= 18; x += 6) py = Math.max(py, kit.ground(x, zFoot + 3));
    const pool = M(pg, createWaterMaterial(0x0f3036, { roughness: 0.1, ripple: 1.4, bowl: 3, shallow: [0.16, 0.4, 0.4], deep: [0.015, 0.07, 0.085], foam: 0.7 }), 0, py + 0.12, zFoot + 3);
    pool.rotation.x = -Math.PI / 2; pool.castShadow = false; g.add(pool);
    const boil = M(new THREE.PlaneGeometry(wBot + 4, 5), kit.fallMaterial(0xf2f6f8, 3.6, 0), 0, py + 0.2, zFoot + 1.5);
    boil.rotation.x = -Math.PI / 2; boil.castShadow = false; g.add(boil);
    // Spray off the foot and off the ledges, and mist drifting up the veil: animated on the GPU.
    const fx = HD.on && kit.quality !== 'low' ? 1 : 0.45;
    g.add(makeSpray('spray', { a: [-wBot / 2, py + 0.2, zFoot + 1], b: [wBot / 2, py + 0.2, zFoot + 1], count: 380 * fx, life: 1.4, speed: 3, rise: 1.3, size: 0.28, opacity: 0.5 }));
    g.add(makeSpray('mist', { a: [-wBot / 2, py + 0.4, zFoot + 1.5], b: [wBot / 2, py + 0.4, zFoot + 1.5], count: 90 * fx, life: 7, speed: 1.3, rise: 1.6, size: 3.2, opacity: 0.09 }));
    const mz = (zTop + zFoot) / 2 + 2, my = base + (H - base) * 0.45;
    g.add(makeSpray('mist', { a: [-wTop / 2 - 4, my, mz], b: [wTop / 2 + 4, my, mz], out: [0, 0.3, 1], count: 50 * fx, life: 6, speed: 0.8, rise: 1.2, size: 2.6, opacity: 0.07 }));
    { const rb = makeRainbow(wBot + 16, 22, 0.22); rb.position.set(0, py + 9, zFoot + 4); g.add(rb); }
    return g;
  },

  beach(kit) {
    const g = new THREE.Group();
    // Reynisdrangar, seen from here off the end of Reynisfjall, are built with Reynisfjara.
    const wood = std(0x6b5137, 0.85);
    for (let i = 0; i < 5; i++) { const d = M(new THREE.CylinderGeometry(0.18, 0.25, 4 + kit.rand() * 3, 7), wood, -16 + i * 8, kit.ground(-16 + i * 8, 12) + 0.2, 12 + kit.rand() * 6); d.rotation.z = Math.PI / 2; d.rotation.y = kit.rand() * 3; g.add(d); }
    return g;
  },

  hotpool(kit, p = {}) {
    const g = new THREE.Group();
    const water = createWaterMaterial(p.color || 0x3fa6c4, { roughness: 0.15, ripple: 0.3, shallow: [0.4, 0.75, 0.8], deep: [0.15, 0.5, 0.6], clarity: 0.15, foam: 0.1, depthAware: false, glow: 0.1 });
    const stone = std(0x6b6660, 0.9), deck = std(0x6b5137, 0.85);
    const n = p.pools || 1, r = p.r || 8;
    for (let i = 0; i < n; i++) {
      const x = n > 1 ? Math.cos(i * 1.7) * r * 1.3 : 0, z = -6 + (n > 1 ? Math.sin(i * 1.7) * r : 0);
      const y = kit.ground(x, z);
      g.add(poolBank(kit, x, z, r, y + 0.58));
      g.add(M(poolStones(kit, x, z, r, y + 0.58), stone));
      const pool = M(new THREE.CircleGeometry(r + 0.6, 48), water, x, y + 0.58, z); pool.rotation.x = -Math.PI / 2; g.add(pool);
      kit.clearGrass(x, z, r + 1.2);
      kit.bath(x, z, r, r, y + 0.58);
      const s = kit.makeMist(50, r * 1.5, 7); s.material = s.material.clone(); s.material.opacity = 0.2; s.material.size = 5; s.position.set(x, y + 0.7, z);
      g.add(s); kit.steam(s);
    }
    // A boardwalk of planks along the pool's side, level with its rim, on a solid base down to the
    // ground. (It was one long slab hanging beside it.)
    {
      const px = n > 1 ? r * 1.3 : 0, py = kit.ground(px, -6) + 0.58, bx = px + r + 1.7, planks = [];
      for (let k = 0; k < 26; k++) { const b = new THREE.BoxGeometry(2.1, 0.07, 0.33); b.translate(bx, py + 0.1 + (kit.rand() - 0.5) * 0.012, -11 + k * 0.36); planks.push(b); }
      g.add(M(mergeGeometries(planks), deck));
      let low = Infinity; for (const [dx, dz] of [[-1, -11], [1, -11], [-1, -2], [1, -2]]) low = Math.min(low, kit.ground(bx + dx, dz));
      const hh = py - low + 0.5; g.add(M(new THREE.BoxGeometry(1.9, hh, 9.2), stone, bx, py + 0.05 - hh / 2, -6.5));
    }
    if (p.hut) {
      // The changing house: dark vertical boards on a concrete base, a row of windows towards the
      // pool, a door, a turf roof on a timber fascia, and a deck along the front.
      const hx = -r - 6, hz = -10, gy = kit.ground(hx, hz), Ma = archMats(), B = new Batch(), F = aframe(null, hx, gy, hz), glass = lmGlass(kit);
      const hut = M(new THREE.BoxGeometry(9, 3.4, 6), Ma.hidden, hx, gy + 1.7, hz); hut.userData.solid = true; g.add(hut);
      B.box(Ma.concrete, F, 0, -0.4, 0, 9.1, 1.0, 6.1, 0x9a9893, { skip: SKIP.ny });
      B.box(Ma.board, F, 0, 1.75, 0, 9, 3.3, 6, 0x2b2e32, { uv: 's', skip: SKIP.ny | SKIP.py });
      B.box(Ma.paint, F, 0, 3.5, 0, 9.5, 0.3, 6.5, 0x3a2f26);
      for (let k = 0; k < 4; k++) addWindow(B, Ma, F, -3.2 + k * 2.1, 1.0, 3.005, 0, 1.4, 1.4, { frame: 0x2a2c2f, style: 'p', glassMat: glass });
      for (const sx of [-1, 1]) addWindow(B, Ma, F, sx * 4.505, 1.2, 1, sx * Math.PI / 2, 1.0, 1.1, { frame: 0x2a2c2f, style: 'p', glassMat: glass });
      B.box(Ma.paint, F, 4.51, 1.05, -1.4, 0.06, 2.1, 1.0, 0x6a3d24);
      B.box(Ma.paint, F, 0, 0.12, 4.0, 9, 0.12, 2, 0x6b5137);
      B.flush(g);
      g.add(M(new THREE.BoxGeometry(9.4, 0.35, 6.4), std(0x4f6233, 0.95), hx, gy + 3.75, hz));
    }
    return g;
  },

  greenhouse(kit) {
    const g = new THREE.Group();
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xcfe2ea, metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.45, emissive: 0xff8fb0, emissiveIntensity: 0 });
    kit.nightLit(glass, 0.55);
    const frame = std(0xdde2e5, 0.5, 0.6), vine = std(0x3f7a2e, 0.9), tomato = std(0xd8322a, 0.5);
    for (const x of [-9, 0, 9]) {
      const y = kit.ground(x, -12);
      const gh = M(new THREE.BoxGeometry(8, 4, 26), glass, x, y + 2, -12); gh.userData.solid = true; g.add(gh);
      const s = new THREE.Shape(); s.moveTo(-4.1, 0); s.lineTo(4.1, 0); s.lineTo(0, 1.6); s.closePath();
      const r = new THREE.ExtrudeGeometry(s, { depth: 26.2, bevelEnabled: false }); r.translate(0, 0, -13.1);
      g.add(M(r, glass, x, y + 4, -12));
      g.add(M(new THREE.BoxGeometry(0.2, 4.2, 26.2), frame, x - 4, y + 2.1, -12));
      g.add(M(new THREE.BoxGeometry(0.2, 4.2, 26.2), frame, x + 4, y + 2.1, -12));
      {
        // Aluminium glazing frame: posts along the walls, rafters and bars up the roof, a ridge and
        // eave beams, a concrete knee wall and gutters, as on real Venlo glasshouses.
        const Ma = archMats(), B = new Batch(), F = aframe(null, x, y, -12), al = 0xd9dde0, a = Math.atan2(1.6, 4.1), L = Math.hypot(4.1, 1.6);
        B.box(Ma.concrete, F, 0, 0.1, 0, 8.2, 0.7, 26.2, 0xb4b1ab, { skip: SKIP.ny });
        for (let z = -13; z <= 13.01; z += 1.3) {
          for (const sx of [-1, 1]) {
            B.box(Ma.paint, F, sx * 4.02, 2.2, z, 0.07, 3.6, 0.07, al);
            B.box(Ma.paint, F, sx * 2.05, 4 + 0.8 + 0.03, z, L, 0.05, 0.06, al, { rz: -sx * a });
          }
        }
        for (const sx of [-1, 1]) { B.box(Ma.paint, F, sx * 4.05, 4.0, 0, 0.18, 0.14, 26.3, al); B.box(Ma.paint, F, sx * 4.05, 1.4, 0, 0.06, 0.06, 26.2, al); }
        B.box(Ma.paint, F, 0, 5.62, 0, 0.14, 0.1, 26.3, al);
        for (const sz of [-1, 1]) for (const xx of [-2.7, -1.35, 0, 1.35, 2.7]) B.box(Ma.paint, F, xx, 2.4 + (xx === 0 ? 0.8 : 0), sz * 13.02, 0.07, 4.0 + (xx === 0 ? 1.6 : 0), 0.07, al);
        // Grow lamps hung under the roof (lit through the glass at night).
        for (let z = -11; z <= 11; z += 2.2) B.box(Ma.paint, F, 0, 3.6, z, 6.4, 0.06, 0.12, 0x2a2c2f);
        B.flush(g);
      }
      for (let k = 0; k < 6; k++) {
        g.add(M(new THREE.BoxGeometry(0.6, 2.6, 3.2), vine, x - 1.6 + (k % 2) * 3.2, y + 1.3, -24 + k * 4));
        g.add(M(new THREE.SphereGeometry(0.22, 8, 6), tomato, x - 1.6 + (k % 2) * 3.2 + 0.4, y + 1.5, -24 + k * 4));
      }
    }
    return g;
  },

  hotriver(kit) {
    const g = new THREE.Group();
    const pts = [];
    for (let i = 0; i <= 16; i++) { const z = 10 - i * 4, x = Math.sin(i * 0.5) * 5; pts.push({ x, y: kit.ground(x, z) + 0.3 + i * 0.02, z }); }
    g.add(M(riverGeometry(pts, 3.2), createRiverMaterial({ shallow: [0.34, 0.6, 0.62], deep: [0.1, 0.3, 0.34], speed: 0.8 })));
    for (let i = 2; i <= 14; i += 4) { const s = kit.makeMist(40, 4, 6); s.material = s.material.clone(); s.material.opacity = 0.2; s.material.size = 4; s.position.set(pts[i].x, pts[i].y, pts[i].z); g.add(s); kit.steam(s); }
    const wood = std(0x6b5137, 0.85);
    for (let i = 0; i < 8; i++) g.add(M(new THREE.BoxGeometry(1.6, 0.2, 2.4), wood, pts[i * 2].x + 3, pts[i * 2].y + 0.2, pts[i * 2].z));
    return g;
  },

  bridge(kit) {
    const g = new THREE.Group();
    const lava = std(0x222325, 0.95), sand = std(0x2a2a2c, 0.95), steel = std(0x5d5f63, 0.5, 0.6), wood = std(0x7a5a3a, 0.8);
    for (const side of [-1, 1]) { const b = M(lump(9, kit.rand, 0.35), lava, side * 11, 1, -8); b.userData.solid = true; g.add(b); }
    g.add(M(new THREE.PlaneGeometry(14, 30).rotateX(-Math.PI / 2), sand, 0, 0.2, -8));
    g.add(M(new THREE.BoxGeometry(18, 0.3, 2.2), wood, 0, 3.2, -8));
    for (const x of [-7, 7]) for (const z of [-9, -7]) g.add(M(new THREE.CylinderGeometry(0.12, 0.12, 4.4, 8), steel, x, 1.6, z));
    for (const z of [-9.1, -6.9]) g.add(M(new THREE.BoxGeometry(18, 0.08, 0.08), steel, 0, 4.3, z));
    return g;
  },

  // The DC-3 on Sólheimasandur: a stripped silver fuselage, wings and tail gone, the nose torn
  // open, lying tail-down in black sand with the round wing-root stubs beside it.
  planeWreck(kit) {
    const g = new THREE.Group();
    const rand = kit.rand;
    const L0 = -7.2, L1 = 7.4, R = 1.32;
    const tex = wreckSkin(rand);
    const skin = std(0x9d9e99, 0.66, 0.2, { map: tex });
    const inside = std(0x3b3c3a, 0.95, 0, { side: THREE.BackSide });
    const plate = std(0x86877f, 0.7, 0.2), dark = std(0x2c2d2c, 0.9);

    // Fuselage: a tube that rounds into the nose, built along x (nose at +x, a = 0 facing +z).
    const NS = 56, NA = 40;
    const dents = Array.from({ length: 46 }, () => ({ t: L0 + rand() * (L1 - L0) * (0.35 + 0.65 * Math.sqrt(rand())), a: rand() * Math.PI * 2, s: 0.15 + rand() * 0.35, d: 0.03 + rand() * 0.06 }));
    const tear = (a) => 0.5 + 0.45 * Math.sin(a * 3 + 1) * Math.sin(a * 7 + 2) + rand() * 0.25;
    const tears = Array.from({ length: NA + 1 }, (_, i) => tear((i / NA) * Math.PI * 2));
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= NS; j++) {
      for (let i = 0; i <= NA; i++) {
        const a = (i / NA) * Math.PI * 2;
        let t = L0 + ((L1 - L0) * j) / NS;
        if (j > NS - 4) t -= tears[i % NA] * (j - (NS - 4)) / 4;
        const k = Math.max(0, (t - 2.6) / (L1 - 2.6));
        let r = R * Math.sqrt(Math.max(0.05, 1 - k * k * 0.82));
        const yc = -k * k * 0.32;
        // Crushed nose: the lower front on the near side is caved in.
        const low = Math.max(0, -Math.sin(a + 0.5));
        r *= 1 - Math.max(0, (t - 4.9) / 2.5) * low * 0.42;
        for (const d of dents) {
          const da = Math.atan2(Math.sin(a - d.a), Math.cos(a - d.a)) * R, dt = t - d.t;
          r -= d.d * Math.exp(-(da * da + dt * dt) / (d.s * d.s));
        }
        pos.push(t, yc + Math.sin(a) * r * 1.04, Math.cos(a) * r * 0.95);
        uv.push(i / NA, (t - L0) / (L1 - L0));
      }
    }
    for (let j = 0; j < NS; j++) for (let i = 0; i < NA; i++) {
      const p = j * (NA + 1) + i, q = p + NA + 1;
      idx.push(p, q, p + 1, p + 1, q, q + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    const body = new THREE.Group();
    body.add(M(geo, skin), M(geo, inside));
    // Rear bulkhead just inside the cut end, with a doorway.
    const bulk = new THREE.Shape(); bulk.absarc(0, 0, R * 0.98, 0, Math.PI * 2, false);
    const door = new THREE.Path(); door.moveTo(-0.38, -0.9); door.lineTo(0.38, -0.9); door.lineTo(0.38, 0.55); door.lineTo(-0.38, 0.55); door.closePath();
    bulk.holes.push(door);
    const bh = M(new THREE.ShapeGeometry(bulk, 24), std(0x8e8f8a, 0.75, 0.2, { side: THREE.DoubleSide }), L0 + 0.5, 0, 0);
    bh.rotation.y = Math.PI / 2; bh.scale.set(0.95, 1.04, 1);
    body.add(bh);
    // Cockpit frame: bent bars where the windscreen was, and torn sheet curling off the nose.
    const bar = std(0x55564f, 0.6, 0.4);
    for (const [y, z, rz, len] of [[0.62, 0.42, 0.7, 1.1], [0.66, -0.42, 0.62, 1.05], [0.8, 0, 0.9, 0.9], [0.25, 0.7, 1.3, 0.8]]) {
      const b = M(new THREE.CylinderGeometry(0.035, 0.035, len, 5), bar, 6.45, y, z); b.rotation.z = rz; b.rotation.x = (rand() - 0.5) * 0.6; body.add(b);
    }
    for (let i = 0; i < 5; i++) {
      const s = M(new THREE.PlaneGeometry(0.5 + rand() * 0.6, 0.3 + rand() * 0.5, 3, 2), std(0x9d9e99, 0.66, 0.2, { side: THREE.DoubleSide, map: tex }), 6.3 + rand() * 0.6, -0.6 + rand() * 0.9, (rand() < 0.5 ? -1 : 1) * (0.7 + rand() * 0.3));
      const p = s.geometry.attributes.position; for (let v = 0; v < p.count; v++) p.setZ(v, (rand() - 0.5) * 0.18);
      s.geometry.computeVertexNormals(); s.rotation.set(rand() * 1.2, rand() * 3, rand() * 1.2); body.add(s);
    }
    // Broken nose gear legs under the front.
    for (const z of [-0.55, 0.55]) {
      const leg = M(new THREE.CylinderGeometry(0.07, 0.09, 1.5, 7), bar, 3.6, -1.3, z); leg.rotation.z = -0.55; leg.rotation.x = z * 0.4; body.add(leg);
    }

    // Wing-root stubs: a flattened centre section each side ending in the round nacelle drum.
    for (const side of [-1, 1]) {
      const stub = M(new THREE.BoxGeometry(2.6, 0.32, 1.7), plate, -0.6, -0.95, side * 2.2); stub.rotation.x = side * 0.05; body.add(stub);
      const drum = new THREE.Group();
      const shell = M(new THREE.CylinderGeometry(1.12, 1.16, 0.9, 28, 1, true), std(0x9d9e99, 0.66, 0.2, { map: tex, side: THREE.DoubleSide }));
      const face = M(new THREE.CircleGeometry(1.1, 28), std(0x8f908a, 0.72, 0.2, { map: tex }));
      face.position.y = side * 0.4; face.rotation.x = side * -Math.PI / 2;
      drum.add(shell, face);
      // Plates, brackets and bolts on the open face.
      for (let i = 0; i < 9; i++) {
        const a = rand() * Math.PI * 2, rr = rand() * 0.8;
        const b = M(new THREE.BoxGeometry(0.12 + rand() * 0.25, 0.06, 0.08 + rand() * 0.2), i % 3 ? dark : bar, Math.cos(a) * rr, side * 0.44, Math.sin(a) * rr);
        b.rotation.y = rand() * 3; drum.add(b);
      }
      drum.add(M(new THREE.BoxGeometry(0.06, 0.04, 1.9), dark, 0, side * 0.43, 0), M(new THREE.BoxGeometry(1.9, 0.04, 0.06), dark, 0, side * 0.43, 0));
      drum.rotation.x = Math.PI / 2;
      drum.position.set(-0.8, -0.55, side * 3.3);
      body.add(drum);
    }

    // Lie it tail-down with the nose lifted, skewed a little to the road.
    const lay = new THREE.Group();
    lay.add(body);
    body.rotation.z = 0.085;
    body.rotation.x = -0.04;
    body.position.y = kit.ground(0, 0) + 1.2;
    lay.rotation.y = 0.32;
    g.add(lay);

    // A loose belly section lying open beside the tail, its ribs showing.
    const loose = new THREE.Group();
    const half = M(new THREE.CylinderGeometry(1.15, 1.2, 2.6, 20, 1, true, 0, Math.PI), std(0x9d9e99, 0.66, 0.2, { map: tex, side: THREE.DoubleSide }));
    half.rotation.z = Math.PI / 2;
    loose.add(half);
    for (let i = 0; i < 5; i++) {
      const rib = M(new THREE.TorusGeometry(1.12, 0.05, 4, 16, Math.PI), plate, -1.1 + i * 0.55, 0, 0);
      rib.rotation.y = Math.PI / 2; loose.add(rib);
    }
    loose.rotation.set(Math.PI + 0.12, 0.5, 0.06);
    loose.position.set(-9.6, kit.ground(-9.6, 1.5) + 0.75, 1.5);
    g.add(loose);

    // Scraps of sheet metal half sunk in the sand around it.
    for (let i = 0; i < 12; i++) {
      const x = -10 + rand() * 20, z = -6 + rand() * 12;
      if (Math.abs(z) < 3.5 && Math.abs(x) < 8) continue;
      const s = M(new THREE.BoxGeometry(0.3 + rand() * 0.9, 0.03, 0.2 + rand() * 0.6), i % 4 ? plate : dark, x, kit.ground(x, z) + 0.05, z);
      s.rotation.set((rand() - 0.5) * 0.5, rand() * 3, (rand() - 0.5) * 0.5); g.add(s);
    }

    // Solid to drive into: one box the size of the fuselage, along the yawed axis.
    const hit = new THREE.Mesh(new THREE.BoxGeometry(15, 3, 3.2), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 1.5; hit.userData.collide = true;
    lay.add(hit);
    return g;
  },

  church(kit, p = {}) { return p.black ? buildBudaChurch(kit) : buildChurch(kit, { hill: p.hill ?? 0, roof: p.roof ?? 0xa3281e, walls: p.walls ?? 0xf2f0ea, scale: p.scale ?? 1.1 }); },

  // Gatklettur at Arnarstapi, built in nature.js.
  arch(kit, p = {}) { return buildGatklettur(kit, p); },

  // Hásteinsvöllur, the football ground on Heimaey. Local +z runs east along the pitch, +x is
  // north. A grass pitch of 105 by 68 m inside its run-off, the concrete south stand with the
  // changing rooms under its seats, the larger north stand set into a grassy bank, and the rock
  // Hásteinn behind the west goal. No floodlights or advertising: neither is the point of it.
  stadium(kit) {
    const g = new THREE.Group();
    const L = 105, W = 68, RL = 7, RW = 6;          // pitch, and the run-off round it
    const TW = W + 2 * RW, TL = L + 2 * RL;
    const y0 = kit.ground(0, 0) + 0.12;             // the grass, a hand above the levelled pad
    const concrete = std(0xb9b6ae, 0.9), dark = std(0x2b2e31, 0.8), white = std(0xf2f2ee, 0.55);

    // Turf: a slab sunk into the pad (deep enough to count as ground to stand and drive on),
    // mown in stripes and marked out.
    const turf = M(new THREE.BoxGeometry(TW, 1.4, TL), new THREE.MeshStandardMaterial({ map: pitchTexture(TW, TL, W, L), roughness: 0.95 }), 0, y0 - 0.7, 0);
    turf.userData.ground = true;
    turf.userData.keepShape = true;
    g.add(turf);
    // A skirt of grass and earth round the turf, sloping away under the ground, so wherever the
    // land dips at its edge the pitch sits on a low bank rather than a green wall.
    {
      const o = 5, dn = 3, hx = TW / 2, hz = TL / 2, yt = y0 - 0.02, yb = y0 - dn;
      const P = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]], O = [[-hx - o, -hz - o], [hx + o, -hz - o], [hx + o, hz + o], [-hx - o, hz + o]];
      const v = [];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4, a = P[i], b = P[j], c = O[j], d = O[i];
        v.push(a[0], yt, a[1], b[0], yt, b[1], c[0], yb, c[1], a[0], yt, a[1], c[0], yb, c[1], d[0], yb, d[1]); // facing up and out
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(v.length), 3));
      geo.computeVertexNormals();
      const skirt = M(geo, kit.rockMaterial()); skirt.userData.keepShape = true; skirt.userData.notGround = true; g.add(skirt);
    }

    // Goals: white posts and bar, a frame to the back and a net.
    // Mesh of about 12 cm: the sloping net is a plane (its UVs span it), the sides are shapes (UVs in metres).
    const netMat = (rx, ry) => { const t = netTexture(); t.repeat.set(rx, ry); return new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }); };
    const netTop = netMat(7.32 / 0.96, 3.15 / 0.96), net = netMat(1 / 0.96, 1 / 0.96);
    for (const s of [-1, 1]) {
      const gz = s * L / 2, D = 2.0, GW = 7.32, GH = 2.44;
      for (const px of [-GW / 2, GW / 2]) {
        g.add(M(new THREE.CylinderGeometry(0.06, 0.06, GH, 10), white, px, y0 + GH / 2, gz));
        // Struts: from the top of each post down to the back of the frame, and along the ground.
        const strut = M(new THREE.CylinderGeometry(0.03, 0.03, Math.hypot(D, GH), 6), white, px, y0 + GH / 2, gz + s * D / 2); strut.rotation.x = -s * Math.atan2(D, GH); g.add(strut);
        const foot = M(new THREE.CylinderGeometry(0.03, 0.03, D, 6), white, px, y0 + 0.03, gz + s * D / 2); foot.rotation.x = Math.PI / 2; g.add(foot);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.4, 0.4), new THREE.MeshBasicMaterial({ visible: false }));
        post.position.set(px, y0 + 1.2, gz); post.userData.collide = true; g.add(post);
      }
      const bar = M(new THREE.CylinderGeometry(0.06, 0.06, GW + 0.12, 10), white, 0, y0 + GH, gz); bar.rotation.z = Math.PI / 2; g.add(bar);
      const back = M(new THREE.CylinderGeometry(0.03, 0.03, GW, 6), white, 0, y0 + 0.03, gz + s * D); back.rotation.z = Math.PI / 2; g.add(back);
      // The net: sloping from the bar down to the back of the frame, and the two sides.
      const roof = M(new THREE.PlaneGeometry(GW, Math.hypot(D, GH)), netTop, 0, y0 + GH / 2, gz + s * D / 2);
      roof.rotation.x = -s * Math.atan2(D, GH); roof.castShadow = false; g.add(roof);
      for (const px of [-GW / 2, GW / 2]) {
        const side = new THREE.Shape(); side.moveTo(0, 0); side.lineTo(s * D, 0); side.lineTo(0, GH); side.lineTo(0, 0);
        const sm = M(new THREE.ShapeGeometry(side), net, px, y0, gz); sm.rotation.y = -Math.PI / 2; sm.castShadow = false; g.add(sm);
      }
      // A car stops at the back of the net rather than running through the goal.
      const hit = new THREE.Mesh(new THREE.BoxGeometry(GW + 0.6, 2.4, 0.8), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(0, y0 + 1.2, gz + s * (D - 0.2)); hit.userData.collide = true; g.add(hit);
    }
    // Corner flags.
    const flag = std(0xf2c230, 0.7);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      g.add(M(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6), white, sx * W / 2, y0 + 0.75, sz * L / 2));
      const f = M(new THREE.PlaneGeometry(0.45, 0.32), flag, sx * W / 2, y0 + 1.32, sz * L / 2 - sz * 0.23); f.rotation.y = Math.PI / 2; f.material.side = THREE.DoubleSide; g.add(f);
    }

    // Rows of seats, merged into one mesh: from x0 (the front edge, on the pitch side) outward by
    // dir, rows deep, each `step` back and `rise` up, along z from -len/2 to len/2.
    const seatRows = (xFront, dir, yFront, rows, step, rise, len, color) => {
      const parts = [];
      // Each seat: a block to sit on and a backrest (two boxes, so some 2,500 seats stay cheap).
      const pan = new THREE.BoxGeometry(0.4, 0.45, 0.42), backrest = new THREE.BoxGeometry(0.06, 0.4, 0.42);
      for (let r = 0; r < rows; r++) {
        const x = xFront + dir * (r * step + step * 0.42), y = yFront + r * rise;
        for (let z = -len / 2 + 0.3; z < len / 2 - 0.2; z += 0.52) {
          parts.push(pan.clone().translate(x, y + 0.225, z));
          parts.push(backrest.clone().translate(x + dir * 0.22, y + 0.62, z));
        }
      }
      const m = M(mergeGeometries(parts), std(color, 0.5)); m.castShadow = false; return m;
    };
    // A stepped terrace, extruded along z: rows of `step` deep and `rise` high from (xFront, yFront).
    const terrace = (xFront, dir, yBase, yFront, rows, step, rise, len, mat) => {
      const s = new THREE.Shape();
      s.moveTo(xFront, yBase); s.lineTo(xFront, yFront);
      for (let r = 0; r < rows; r++) { const xa = xFront + dir * r * step, ya = yFront + r * rise; s.lineTo(xa + dir * step, ya); s.lineTo(xa + dir * step, ya + rise); }
      const xb = xFront + dir * rows * step; s.lineTo(xb + dir * 0.4, yFront + rows * rise); s.lineTo(xb + dir * 0.4, yBase); s.lineTo(xFront, yBase);
      const geo = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }); geo.translate(0, 0, -len / 2);
      return M(geo, mat);
    };
    const wall = (x, y, z, sx, sy, sz, mat = concrete) => g.add(M(new THREE.BoxGeometry(sx, sy, sz), mat, x, y, z));
    const solid = (x, y, z, sx, sy, sz) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ visible: false })); b.position.set(x, y, z); b.userData.collide = true; g.add(b); };
    const base = y0 - 0.12;

    // South stand: a concrete block with the changing rooms at pitch level, eight rows of seats on
    // top, a back wall and stairs up at each end.
    {
      const xF = -(TW / 2 + 1), len = 62, rows = 8, step = 0.85, rise = 0.42, yF = base + 3.0;
      const block = terrace(xF, -1, base - 1, yF, rows, step, rise, len, concrete);
      g.add(block);
      g.add(seatRows(xF, -1, yF, rows, step, rise, len - 2, 0xf4f4f0));
      const depth = rows * step + 0.4;
      wall(xF - depth - 0.15, yF + rows * rise + 0.6, 0, 0.3, 1.6, len);         // back wall
      for (const s of [-1, 1]) wall(xF - depth / 2, yF + rows * rise / 2 + 0.4, s * (len / 2 + 0.15), depth + 0.3, rows * rise + 1.2, 0.3); // end walls
      // The changing-room front: doors, windows and the players' tunnel in the middle.
      const glass = std(0x1d2a33, 0.25, 0.1, { emissive: 0xffd9a0, emissiveIntensity: 0 }); kit.nightLit(glass, 1.4);
      for (let z = -len / 2 + 4; z <= len / 2 - 4; z += 6) {
        if (Math.abs(z) < 3) continue;
        wall(xF + 0.03, base + 1.6, z, 0.08, 1.1, 2.6, glass);
      }
      wall(xF + 0.03, base + 1.15, 0, 0.1, 2.3, 3.4, dark);                         // tunnel
      // The back, facing the town: the clubhouse windows and its entrance under a canopy.
      const xB = xF - depth - 0.03;
      for (let z = -len / 2 + 4; z <= len / 2 - 4; z += 5) { if (Math.abs(z) > 4) { wall(xB, base + 1.7, z, 0.08, 1.1, 2.4, glass); wall(xB, base + 4.4, z, 0.08, 0.9, 2.4, glass); } }
      wall(xB, base + 1.2, 0, 0.1, 2.4, 3.2, std(0x3f5d74, 0.6));
      wall(xB - 1.1, base + 2.7, 0, 2.2, 0.15, 5.0, dark);
      for (const s of [-1, 1]) wall(xF + 0.03, base + 1.1, s * 9, 0.08, 2.2, 1.0, std(0x3f5d74, 0.6)); // doors
      // Stairs up at both ends.
      // Stairs up at both ends, climbing toward the stand to the level of the first row.
      for (const s of [-1, 1]) for (let k = 0; k < 10; k++) wall(xF - 1.6, base + (k + 1) * 0.15, s * (len / 2 + 0.16 + (9 - k) * 0.32), 3.0, (k + 1) * 0.3, 0.32);
      solid(xF - depth / 2, base + 3, 0, depth + 0.6, 6, len + 1);
      // Dugouts in front, either side of the halfway line.
      for (const s of [-1, 1]) {
        const dz = s * 9, dx = -(W / 2 + 2.4);
        wall(dx - 0.9, base + 1.0, dz, 0.12, 2.0, 4.2, dark);
        for (const e of [-1, 1]) wall(dx - 0.2, base + 1.0, dz + e * 2.05, 1.5, 2.0, 0.1, dark);
        wall(dx - 0.2, base + 2.05, dz, 1.6, 0.1, 4.3, std(0x9fb4c0, 0.2, 0, { transparent: true, opacity: 0.55 }));
        wall(dx - 0.55, base + 0.45, dz, 0.5, 0.12, 3.8, std(0x2f4f6e, 0.6));
        solid(dx - 0.3, base + 1, dz, 1.6, 2, 4.3);
      }
    }

    // North stand: the larger one, built into the slope. Twelve rows of seats on a concrete
    // terrace, with a grass bank either side and behind running up into the hillside.
    {
      const xF = TW / 2 + 1, len = 70, rows = 12, step = 0.8, rise = 0.4, yF = base + 0.9;
      g.add(terrace(xF, 1, base - 1, yF, rows, step, rise, len, concrete));
      g.add(seatRows(xF, 1, yF, rows, step, rise, len - 2, 0xf4f4f0));
      const depth = rows * step + 0.4, top = yF + rows * rise;
      wall(xF - 0.15, base + 0.9, 0, 0.3, 1.8, len + 0.6);                         // low wall along the front
      // The bank: from the ends of the terrace and behind it, grass sloping down to the ground.
      // The bank in the landscape's own grass and rock (the terrain shader reads the vertex colours).
      const grass = kit.rockMaterial();
      const earth = (geo) => { geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3)); return geo; };
      const bank = new THREE.Shape();
      bank.moveTo(xF - 0.2, base - 1); bank.lineTo(xF - 0.2, base + 0.6); bank.lineTo(xF + depth, top + 0.2); bank.lineTo(xF + depth + 6, top + 0.4); bank.lineTo(xF + depth + 17, base - 1);
      for (const s of [-1, 1]) {
        // Each end of the terrace: a wedge of bank that tapers away along the pitch.
        const geo = new THREE.ExtrudeGeometry(bank, { depth: 12, bevelEnabled: false });
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i), k = 1 - (z / 12) * 0.85; pos.setY(i, base - 1 + (pos.getY(i) - base + 1) * k); }
        geo.computeVertexNormals();
        earth(geo);
        if (s < 0) mirrorZ(geo);
        const m = M(geo, grass, 0, 0, s * len / 2);
        m.userData.ground = true; g.add(m);
      }
      const behind = new THREE.Shape();
      behind.moveTo(xF + depth, base - 1); behind.lineTo(xF + depth, top + 0.2); behind.lineTo(xF + depth + 6, top + 0.4); behind.lineTo(xF + depth + 17, base - 1);
      const bg = earth(new THREE.ExtrudeGeometry(behind, { depth: len, bevelEnabled: false })); bg.translate(0, 0, -len / 2);
      const bm = M(bg, grass); bm.userData.ground = true; g.add(bm);
      wall(xF + depth + 0.15, top + 0.5, 0, 0.3, 1.0, len, white);                  // rail along the top
      solid(xF + depth / 2, base + 2.5, 0, depth + 0.6, 5, len + 1);
    }

    // Hásteinn: the high rock behind the west goal, with a couple of boulders fallen from it.
    for (const [x, z, sx, sy, sz, ry] of [[8, -TL / 2 - 17, 13, 17, 9, 0.35], [-6, -TL / 2 - 21, 8, 10, 7, -0.4], [21, -TL / 2 - 20, 7, 7, 6, 0.9]]) {
      const rock = M(crag(kit.rand, sx, sy, sz), kit.rockMaterial(), x, kit.ground(x, z) - 1, z); rock.rotation.y = ry;
      rock.userData.collide = true; g.add(rock);
    }
    for (const [x, z, s] of [[-12, -TL / 2 - 9, 3.2], [24, -TL / 2 - 7, 2.4]]) {
      const b = M(lump(s, kit.rand, 0.75), kit.rockMaterial(), x, kit.ground(x, z) + s * 0.4, z);
      b.userData.collideCircle = s * 0.9; g.add(b);
    }
    return g;
  },

  // Hvítserkur: a basalt stack standing in the sea off a black beach, shaped like a drinking
  // beast, with a narrow trunk on one side and two arches at its feet. It rises from the
  // seabed, so its base runs well below the water and it stands on a low shelf at the waterline.
  // Hvítserkur, built in nature.js.
  stack(kit) { return buildHvitserkur(kit); },

  // Dimmuborgir, built in nature.js.
  pillars(kit) { return buildDimmuborgir(kit); },

  cave(kit) {
    const g = new THREE.Group();
    const lava = std(0x232426, 0.95);
    const shell = new THREE.SphereGeometry(9, 24, 12, Math.PI * 0.65, Math.PI * 1.7, 0, Math.PI / 2);
    const m = M(shell, new THREE.MeshStandardMaterial({ color: 0x232426, roughness: 0.95, side: THREE.DoubleSide }), 0, -1, -10); g.add(m);
    for (let i = 0; i < 10; i++) { const r = M(lump(2 + kit.rand() * 2, kit.rand, 0.5), lava, Math.cos(i) * 10, kit.ground(Math.cos(i) * 10, -10 + Math.sin(i) * 9) + 0.5, -10 + Math.sin(i) * 9); g.add(r); }
    const pool = M(new THREE.CircleGeometry(5, 24), createWaterMaterial(0x35b2d8, { roughness: 0.03, ripple: 0.2, shallow: [0.3, 0.8, 0.95], deep: [0.05, 0.45, 0.7], depthAware: false, foam: 0, glow: 0.35 }), 0, -0.8, -10);
    pool.rotation.x = -Math.PI / 2; g.add(pool);
    const s = kit.makeMist(30, 5, 4); s.material = s.material.clone(); s.material.opacity = 0.2; s.position.set(0, -0.5, -10); g.add(s); kit.steam(s);
    return g;
  },

  rhyolite(kit) {
    const g = new THREE.Group();
    // The stream follows the ground a metre at a time, so it never bridges a dip.
    const pts = []; for (let i = 0; i <= 30; i++) { const x = -10 + i, z = -6 + Math.sin(i / 3) * 3; pts.push({ x, y: kit.ground(x, z) + 0.3, z }); }
    g.add(M(riverGeometry(pts, 3), createRiverMaterial({ shallow: [0.34, 0.6, 0.62], deep: [0.1, 0.3, 0.34], speed: 0.6 })));
    const s = kit.makeMist(50, 10, 6); s.material = s.material.clone(); s.material.opacity = 0.18; s.material.size = 4; s.position.set(0, kit.ground(0, -6) + 0.5, -6); g.add(s); kit.steam(s);
    // The mountain hut: pale timber walls on a concrete base, a green corrugated roof, white
    // windows and a door with steps towards the trail (archkit.js). Same 8 x 5 footprint as before.
    g.add(streetHouse(kit, 14, 4, { w: 5, d: 8, h: 3, wall: 0xd8d4cb, roof: 0x2f4a33, face: 1, rot: Math.PI / 2 }));
    return g;
  },

  silfra(kit) {
    const g = new THREE.Group();
    for (const side of [-1, 1]) { const w = kit.rockBox(6, 8, 36); w.position.set(side * 4.2, 1, -14); w.userData.collide = true; g.add(w); }
    const water = createWaterMaterial(0x1f8fb0, { roughness: 0.02, ripple: 0.15, shallow: [0.25, 0.75, 0.85], deep: [0.03, 0.3, 0.5], clarity: 0.08, foam: 0, depthAware: false });
    const w = M(new THREE.PlaneGeometry(2.6, 34).rotateX(-Math.PI / 2), water, 0, 1.2, -14); g.add(w);
    g.add(M(new THREE.BoxGeometry(1.4, 0.2, 6), std(0x6b5137, 0.85), 0, 5.1, 2));
    return g;
  },
};
