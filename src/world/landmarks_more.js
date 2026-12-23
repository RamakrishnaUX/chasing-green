import * as THREE from 'three';
import { harpaInterior, churchInterior, wall as hiddenWall, HARPA_DOOR, CHURCH_DOOR } from './halls.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createWaterMaterial, createRiverMaterial, riverGeometry, rockMaterial } from './materials.js';
import { poolBank, poolStones, timberHouse } from './landmarks_extra.js';
import { KERID, keridU, keridProfile, keridWob } from './geo.js';
import { HD } from './hd.js';
import { glacierIceMaterial } from './ice.js';
import { buildAsbyrgi as buildAsbyrgiRock } from './nature.js';
import { townChurch, husavikChurch } from './archkit.js';

// New landmarks. Every builder works in the landmark's local frame: +z faces the road
// (or the sea for coastal ones), y = 0 is the ground at the landmark's centre.
// kit gives shared helpers: ground(lx, lz), rand(), makeWaterfall, makeMist, materials,
// nightLit(mat, k), auroraLit(mat, k), update(fn), emit(type, data), quality.

const lerp = (a, b, t) => a + (b - a) * t;
const std = (color, rough = 0.85, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
// A grassy knoll under a building: level on top, then easing down to the land all round. Its rim
// is laid on the ground itself, a little below the surface, so on a slope it never stands proud
// of the land (a flat-bottomed cylinder hung in the air on the downhill side and could be driven
// under). Returns the mesh and the knoll's height at a local point, for placing things on it.
function knoll(kit, { top, topR, R, color }) {
  const rings = 14, segs = 56, smooth = (t) => t * t * (3 - 2 * t);
  const heightAt = (lx, lz) => {
    const r = Math.hypot(lx, lz);
    if (r >= R) return kit.ground(lx, lz) - 0.4;
    const t = smooth(Math.min(1, Math.max(0, (R - r) / (R - topR))));
    return lerp(Math.min(kit.ground(lx, lz) - 0.4, top), top, t);
  };
  const pos = [0, top, 0], idx = [];
  for (let i = 1; i <= rings; i++) {
    const r = topR * 0.6 + (R - topR * 0.6) * (i / rings);
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos.push(x, heightAt(x, z), z);
    }
  }
  for (let k = 0; k < segs; k++) idx.push(0, 1 + ((k + 1) % segs), 1 + k);
  for (let i = 1; i < rings; i++) for (let k = 0; k < segs; k++) {
    const a = 1 + (i - 1) * segs + k, b = 1 + (i - 1) * segs + ((k + 1) % segs), c = a + segs, d = b + segs;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Drawn with the land's own shader (grass on the slopes, bare earth where it steepens, snow in
  // winter, the scanned textures on the realistic look), so it is the same turf as the field it
  // rises from in every season. It was one flat green, bright as a lawn even under snow. (Its
  // colour attribute is the land's masks, black sand, lava and ice, all off.)
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  const mesh = M(g, rockMaterial());
  mesh.userData.keepShape = true;
  mesh.userData.ground = true; // you drive up it, not into it
  return { mesh, heightAt };
}

function M(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function gable(w, d, h, over = 0.4) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 - over, 0); s.lineTo(w / 2 + over, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d + over * 2, bevelEnabled: false });
  g.translate(0, 0, -(d + over * 2) / 2);
  return g;
}
// A lumpy rock: subdivided sphere pushed in and out.
export function lump(size, rand, flat = 0.7, detail = size > 1.5 ? 3 : size > 0.6 ? 2 : 1) {
  const g = new THREE.IcosahedronGeometry(size, detail);
  const p = g.attributes.position;
  const k = [rand() * 6, rand() * 6, rand() * 6];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.25 * Math.sin(x * 2.3 / size + k[0]) * Math.sin(z * 1.9 / size + k[1]) + 0.15 * Math.sin(y * 3.1 / size + k[2]);
    p.setXYZ(i, x * n, y * n * flat, z * n);
  }
  // Lit as one rounded stone, not as flat facets (each corner was lit by its own face alone).
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const m = mergeVertices(g, size * 1e-3); m.computeVertexNormals();
  const out = m.toNonIndexed(), np = out.attributes.position.count;
  out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(np * 2), 2));
  return out;
}
// Vertex-coloured block, for banded cliffs (Hengifoss) and mossy walls.
function bandedBox(w, h, d, colourAt) {
  const g = new THREE.BoxGeometry(w, h, d, 2, Math.max(4, Math.round(h / 1.2)), 2);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { colourAt(p.getX(i), p.getY(i) + h / 2, p.getZ(i), c); col.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// ---------- Reykjavík ----------
export function buildHallgrimskirkja(kit) {
  const g = new THREE.Group();
  // Pale concrete, warmly uplit at night: the glow is strongest at the base and fades upward.
  const concrete = std(0xb9b0a3, 0.9, 0, { emissive: 0xffc27a, emissiveIntensity: 0 });
  kit.nightLit(concrete, 0.55);
  concrete.userData.localShading = true; // shades by each part's own height: never merged
  // The concrete itself: a fine grain, faint rain streaks running down the columns, and a
  // little grime at the foot, so it reads as weathered concrete rather than flat paint.
  concrete.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vObjY; varying vec3 vCW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjY = position.y; vCW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying float vObjY; varying vec3 vCW;
float hgH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hgN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hgH(i), hgH(i + vec2(1, 0)), f.x), mix(hgH(i + vec2(0, 1)), hgH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float grain = hgN(vCW.xy * 7.0) * 0.5 + hgN(vCW.zy * 7.0 + 3.1) * 0.5;
  float blot = hgN(vCW.xz * 0.35 + vCW.y * 0.15);
  float streak = hgN(vec2((vCW.x + vCW.z) * 2.3, vCW.y * 0.08));
  float foot = 1.0 - smoothstep(0.0, 5.0, vObjY);
  diffuseColor.rgb *= (0.9 + 0.1 * grain) * (0.94 + 0.08 * blot) * (1.0 - 0.09 * smoothstep(0.6, 0.95, streak)) * (1.0 - 0.14 * foot);
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (0.85 + 0.25 * hgN(vCW.xy * 3.0)), 0.0, 1.0);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.18 + 1.1 * (1.0 - smoothstep(0.0, 34.0, vObjY));');
  };
  const parts = [];
  // A fluted column with a slanted top: an octagonal prism, squashed to a narrow pier.
  const column = (x, z, w, d, h, slope, side, rotY = 0) => {
    const c = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1);
    c.rotateY(Math.PI / 8);
    c.translate(0, 0.5, 0);
    const p = c.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i) * w, lz = p.getZ(i) * d;
      let y = p.getY(i) * (h + 1) - 1; // one unit below ground so it never floats
      if (p.getY(i) > 0.5) y -= side * lx * slope; // cut the top at an angle, falling outward
      p.setXYZ(i, lx, y, lz);
    }
    c.rotateY(rotY);
    c.translate(x, 0, z);
    parts.push(c);
  };

  // ---------- Tower ----------
  const TW = 8.6, TD = 7.4, TH = 50;
  // Solid above the vestibule; the foot of the tower is built hollow (halls.js), with its door.
  const LOW = 8;
  const tower = new THREE.BoxGeometry(TW, TH - LOW, TD); tower.translate(0, LOW + (TH - LOW) / 2, 0); parts.push(tower);
  // Ribs on the tower's front corners, stepping up toward the top.
  for (const side of [-1, 1]) for (let k = 0; k < 3; k++) column(side * (TW / 2 - 0.45 - k * 0.95), TD / 2 + 0.25, 0.8, 0.9, TH - 4 + k * 1.5, 0.6, side);
  // Belfry storey and the stepped, crenellated top.
  const steps = [[TW + 0.6, 2.2, TD + 0.6], [TW - 0.8, 2.6, TD - 0.8], [TW - 2.4, 2.6, TD - 2.4], [TW - 4.0, 2.4, TD - 4.0], [TW - 5.4, 2.2, TD - 5.4]];
  let y = TH;
  for (const [w, h, d] of steps) { const s2 = new THREE.BoxGeometry(w, h, d); s2.translate(0, y + h / 2, 0); parts.push(s2); y += h;
    // Crenellations: small ribs around each step's edge.
    for (const sx of [-1, 1]) for (let k = -1; k <= 1; k++) { const r = new THREE.BoxGeometry(0.5, 1.2, 0.5); r.translate(sx * (w / 2 - 0.25), y + 0.3, k * (d / 3)); parts.push(r); const r2 = new THREE.BoxGeometry(0.5, 1.2, 0.5); r2.translate(k * (w / 3), y + 0.3, sx * (d / 2 - 0.25)); parts.push(r2); }
  }
  const cap = new THREE.ConeGeometry(1.9, 7, 4); cap.rotateY(Math.PI / 4); cap.translate(0, y + 3.5, 0); parts.push(cap);
  const topY = y + 7;

  // ---------- The wings: concave organ-pipe columns, bending back along the nave ----------
  const N = 24;
  for (const side of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const h = 6 + (TH - 10) * Math.pow(1 - t, 2.4);           // concave fall from the tower
      const x = side * (TW / 2 + 0.55 + i * 1.08);
      const back = -Math.pow(t, 1.8) * 9;                        // the outer columns curve back
      column(x, TD / 2 - 2.2 + back, 0.92, 3.4, h, 0.9, side, side * t * 0.35);
      hiddenWall(g, x, TD / 2 - 2.2 + back, 0.92, 3.4, side * t * 0.35);
    }
  }
  // Nave behind the tower, with columns along its sides.
  for (const side of [-1, 1]) for (let k = 0; k < 12; k++) column(side * 7.4, -6 - k * 2.6, 0.9, 1.2, 14, 0.4, side);

  const merged = mergeGeometries(parts.map((q) => q.index ? q.toNonIndexed() : q));
  merged.computeVertexNormals();
  const body = M(merged, concrete);
  g.add(body);
  churchInterior(g, kit, { TW, TD, concrete, lower: LOW });
  const roof = M(gable(14.2, 34.4, 5), std(0x6c7075, 0.55, 0.35), 0, 14, -21); g.add(roof);

  // ---------- Openings that glow at night ----------
  const glow = std(0x2a2014, 0.5, 0, { emissive: 0xffb54a, emissiveIntensity: 0.05 }); kit.nightLit(glow, 2.0);
  const dark = std(0x1d1c1b, 0.7);
  // Vertical row of slit windows up the tower face.
  for (let k = 0; k < 9; k++) g.add(M(new THREE.BoxGeometry(0.45, 1.0, 0.12), k % 2 ? glow : dark, 0, 18 + k * 3.4, TD / 2 + 0.06));
  // Belfry: three pointed openings on each face.
  // With door: a doorway cut out of its foot (w wide, h high), so you can walk in through it.
  const lancet = (w, h, door) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0);
    if (door) { sh.lineTo(-door.w / 2, 0); sh.lineTo(-door.w / 2, door.h); sh.lineTo(door.w / 2, door.h); sh.lineTo(door.w / 2, 0); }
    sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w * 0.8); sh.quadraticCurveTo(w / 2, h - w * 0.15, 0, h); sh.quadraticCurveTo(-w / 2, h - w * 0.15, -w / 2, h - w * 0.8); sh.closePath(); return new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false }); };
  for (const [fx, fz, ry] of [[0, TD / 2 + 0.32, 0], [0, -TD / 2 - 0.32, Math.PI], [TW / 2 + 0.32, 0, Math.PI / 2], [-TW / 2 - 0.32, 0, -Math.PI / 2]]) {
    for (const k of [-1, 0, 1]) { const m = M(lancet(1.0, 2.8), glow); m.position.set(fx + Math.cos(ry) * k * 1.9, TH + 0.4, fz - Math.sin(ry) * k * 1.9); m.rotation.y = ry; g.add(m); }
  }
  // Clock faces on the front and both sides.
  const face = std(0xf2efe6, 0.4, 0, { emissive: 0xfff1d0, emissiveIntensity: 0 }); kit.nightLit(face, 1.4);
  for (const [fx, fz, ry] of [[0, TD / 2 + 0.05, 0], [TW / 2 + 0.05, 0, Math.PI / 2], [-TW / 2 - 0.05, 0, -Math.PI / 2]]) {
    const c = M(new THREE.CircleGeometry(1.15, 28), face); c.position.set(fx, TH - 4.5, fz); c.rotation.y = ry; g.add(c);
    const rim = M(new THREE.TorusGeometry(1.2, 0.08, 6, 28), dark); rim.position.set(fx, TH - 4.5, fz); rim.rotation.y = ry; g.add(rim);
    for (const [len, ang] of [[0.8, 0.6], [0.55, 2.2]]) { const hnd = M(new THREE.BoxGeometry(0.07, len, 0.04), dark); hnd.position.set(fx + Math.cos(ry) * Math.sin(ang) * len / 2 * 0 , TH - 4.5 + Math.cos(ang) * len / 2, fz); hnd.rotation.set(0, ry, -ang); hnd.position.x += Math.cos(ry) * Math.sin(ang) * len / 2; hnd.position.z -= Math.sin(ry) * Math.sin(ang) * len / 2; hnd.position.addScaledVector(new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)), 0.03); g.add(hnd); }
  }
  // Entrance: recessed pointed-arch surround, the tall stained-glass lancet, and the door below.
  const surround = M(lancet(4.2, 17, CHURCH_DOOR), std(0xbab3a7, 0.85)); surround.position.set(0, 0, TD / 2 + 0.02); g.add(surround);
  const recess = M(lancet(3.4, 16.2, { w: CHURCH_DOOR.w, h: CHURCH_DOOR.h - 0.2 }), std(0x8e877c, 0.85)); recess.position.set(0, 0.2, TD / 2 + 0.08); g.add(recess);
  // Stained glass: vertical strips of colour inside the lancet.
  const glassCols = [0x2c5fd6, 0xd8a23a, 0xc23a3a, 0x3fa36b, 0x7d4fc9, 0x2c8fd6, 0xd8c24a];
  for (let k = 0; k < 7; k++) {
    const m = std(glassCols[k], 0.3, 0, { emissive: glassCols[k], emissiveIntensity: 0.08 }); kit.nightLit(m, 1.6);
    g.add(M(new THREE.BoxGeometry(0.28, 8.5 - Math.abs(k - 3) * 0.7, 0.1), m, -1.05 + k * 0.35, 9.5 + (8.5 - Math.abs(k - 3) * 0.7) / 2, TD / 2 + 0.22));
  }
  const glassArch = M(lancet(2.5, 10.4), std(0x2a3a5a, 0.3, 0, { emissive: 0x3a5a9a, emissiveIntensity: 0 })); kit.nightLit(glassArch.material, 0.6); glassArch.position.set(0, 7.6, TD / 2 + 0.15); g.add(glassArch);
  // The doors stand open, folded back against the inside of the doorway.
  const doorMat = std(0x2a2422, 0.7);
  for (const sx of [-1, 1]) { const leaf = M(new THREE.BoxGeometry(0.1, CHURCH_DOOR.h - 0.1, CHURCH_DOOR.w / 2 - 0.05), doorMat, sx * (CHURCH_DOOR.w / 2 - 0.07), CHURCH_DOOR.h / 2, TD / 2 - 0.6 - CHURCH_DOOR.w / 4); g.add(leaf); }
  const emblem = M(new THREE.TorusGeometry(0.55, 0.12, 8, 24), std(0xb32a22, 0.5, 0, { emissive: 0x8a1a12, emissiveIntensity: 0 }), 0, 5.6, TD / 2 + 0.33); kit.nightLit(emblem.material, 0.6); g.add(emblem);
  g.add(M(new THREE.CircleGeometry(0.4, 18), emblem.material, 0, 5.6, TD / 2 + 0.32));
  // Gold cross on the very top.
  const gold = std(0xd8b84a, 0.3, 0.85);
  g.add(M(new THREE.BoxGeometry(0.22, 2.6, 0.22), gold, 0, topY + 1.3, 0));
  g.add(M(new THREE.BoxGeometry(1.2, 0.22, 0.22), gold, 0, topY + 1.9, 0));

  // ---------- Low steel railings in front of the wings ----------
  const steel = std(0x6d6f72, 0.45, 0.7);
  for (const side of [-1, 1]) {
    const x0 = side * (TW / 2 + 1.5), x1 = side * (TW / 2 + N * 1.08);
    for (let k = 0; k <= 10; k++) { const x = lerp(x0, x1, k / 10); g.add(M(new THREE.BoxGeometry(0.07, 0.9, 0.07), steel, x, 0.45, TD / 2 + 1.6 - Math.pow(k / 10, 1.8) * 8)); }
    for (let k = 0; k < 10; k++) {
      const xa = lerp(x0, x1, k / 10), xb = lerp(x0, x1, (k + 1) / 10);
      const za = TD / 2 + 1.6 - Math.pow(k / 10, 1.8) * 8, zb = TD / 2 + 1.6 - Math.pow((k + 1) / 10, 1.8) * 8;
      const L = Math.hypot(xb - xa, zb - za);
      const r = M(new THREE.BoxGeometry(0.05, 0.05, L), steel, (xa + xb) / 2, 0.88, (za + zb) / 2); r.rotation.y = Math.atan2(xb - xa, zb - za); g.add(r);
    }
  }

  // ---------- Patterned paving in front: dark stone with pale lines ----------
  // It stops well short of the road in front.
  const pave = M(new THREE.PlaneGeometry(64, 28), std(0x2a2b2d, 0.85), 0, 0.1, 18);
  pave.rotation.x = -Math.PI / 2; g.add(pave);
  const line = std(0xb8b5ad, 0.8);
  const strip = (x, z, w, l, rot) => { const m = M(new THREE.PlaneGeometry(w, l), line, x, 0.13, z); m.rotation.set(-Math.PI / 2, 0, rot); g.add(m); };
  for (let i = 0; i < 4; i++) { const s2 = 5 + i * 5; strip(0, 18 - s2 * 0.5, s2 * 2, 0.35, 0); strip(0, 18 + s2 * 0.5, s2 * 2, 0.35, 0); strip(-s2, 18, 0.35, s2, 0); strip(s2, 18, 0.35, s2, 0); }
  for (const r of [0.6, -0.6]) strip(0, 18, 0.35, 50, r);
  return g;
}

export function buildHarpa(kit) {
  // A dark, angular hall wrapped in Olafur Eliasson's facade: thousands of glass cells in a
  // honeycomb, each a shallow six-sided prism of iridescent glass that shifts between sea green,
  // gold and violet with the angle, and lights up in its own colour at night.
  const g = new THREE.Group();
  const W = 34, D = 24, H0 = 21, H1 = 15; // front taller than back; the roof falls toward the land
  // Footprint corners (local, +z faces the sea), the front wall leaning out a little at the top.
  const lean = 1.6;
  const top = (x, z) => lerp(H1, H0, (z + D / 2) / D) + (x / W) * 2.5;
  const shell = new THREE.BufferGeometry();
  const P = [], I = [], RP = [], RI = [];
  const quad = (a, b, c, d, p = P, i = I) => { const k = p.length / 3; p.push(...a, ...b, ...c, ...d); i.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const X = W / 2, Z = D / 2;
  const fl = (x) => [x, -1, Z], ft = (x) => [x, top(x, Z), Z + lean];
  // The front, with the way in: a doorway in the middle of the glass.
  const fy = (x, y) => [x, y, Z + (lean * (y + 1)) / (top(x, Z) + 1)];
  const dw = HARPA_DOOR.w / 2, dh = HARPA_DOOR.h;
  quad(fl(-X), fl(-dw), ft(-dw), ft(-X));
  quad(fl(dw), fl(X), ft(X), ft(dw));
  quad(fy(-dw, dh), fy(dw, dh), ft(dw), ft(-dw));
  quad([X, -1, -Z], [-X, -1, -Z], [-X, top(-X, -Z), -Z], [X, top(X, -Z), -Z]); // back
  quad([X, -1, Z], [X, -1, -Z], [X, top(X, -Z), -Z], ft(X));                 // east
  quad([-X, -1, -Z], [-X, -1, Z], ft(-X), [-X, top(-X, -Z), -Z]);            // west
  quad(ft(-X), ft(X), [X, top(X, -Z), -Z], [-X, top(-X, -Z), -Z], RP, RI);   // roof
  shell.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  shell.setIndex(I);
  shell.computeVertexNormals();
  // The walls are seen from outside only, so from inside you look out through the glass cells.
  const body = M(shell.toNonIndexed(), std(0x161b21, 0.35, 0.75));
  body.geometry.computeVertexNormals();
  body.position.z = -4;
  g.add(body);
  // The roof is also the foyer's ceiling: dark and mirror-like from below.
  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(RP, 3));
  roofGeo.setIndex(RI);
  roofGeo.computeVertexNormals();
  const roof = M(roofGeo, std(0x0f1216, 0.18, 0.85, { side: THREE.DoubleSide }), 0, 0, -4);
  g.add(roof);
  // Door frame, and the glass doors standing open.
  const steel = std(0x2a2e33, 0.4, 0.7), doorGlass = new THREE.MeshPhysicalMaterial({ color: 0xbfd8e0, roughness: 0.05, transparent: true, opacity: 0.3 });
  const fz = fy(0, dh / 2)[2] - 4;
  for (const sx of [-1, 1]) {
    g.add(M(new THREE.BoxGeometry(0.16, dh + 1, 0.3), steel, sx * (dw + 0.08), dh / 2 - 0.5, fz));
    const leaf = M(new THREE.BoxGeometry(0.05, dh - 0.1, dw - 0.1), doorGlass, sx * (dw - 0.1), dh / 2, fz - dw / 2);
    leaf.castShadow = false; g.add(leaf);
  }
  g.add(M(new THREE.BoxGeometry(dw * 2 + 0.32, 0.18, 0.3), steel, 0, dh + 0.09, fy(0, dh)[2] - 4));

  // The cells. Iridescent physical glass reflects the sky and shifts colour with the angle.
  const cellGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.24, 6, 1);
  cellGeo.rotateX(Math.PI / 2);
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0.55, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03,
    iridescence: 0.7, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 620], envMapIntensity: 0.5,
    emissive: 0xffffff, emissiveIntensity: 0,
  });
  glass.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader
    .replace('#include <color_fragment>', '#include <color_fragment>\n#ifdef USE_COLOR\ndiffuseColor.rgb = mix(vec3(0.02, 0.03, 0.04), vColor, 0.12);\n#endif')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor;\n#endif'); };
  kit.nightLit(glass, 0.55, 0);
  const palette = [0x1f9a80, 0x2266c0, 0x6a3cc0, 0xc88a1c, 0x22a6b8, 0x3f9f46, 0x8a9ab0];
  const cells = [];
  // Fill each wall: a staggered honeycomb laid out in the wall's own plane.
  const wall = (o, u, v, w, hAt, skip) => {
    const sx = 1.12, sy = 0.97;
    for (let r = 0; r * sy < 40; r++) for (let k = 0; k * sx < w; k++) {
      const a = k * sx + (r % 2 ? sx / 2 : 0) + 0.6, b = r * sy + 0.6;
      if (a > w - 0.6 || b > hAt(a) - 0.7) continue;
      if (skip && skip(a, b)) continue;
      cells.push(o.clone().addScaledVector(u, a).addScaledVector(v, b));
    }
  };
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const frontUp = V3(0, top(0, Z) + 1, lean).normalize();
  const cellFaces = [];
  const addWall = (o, u, v, n, w, hAt, skip) => { const before = cells.length; wall(o, u, v, w, hAt, skip); for (let k = before; k < cells.length; k++) cellFaces.push(n); };
  addWall(V3(-X, -1, Z + 0.17), V3(1, 0, 0), frontUp, V3(0, 0, 1), W, (a) => top(a - X, Z) + 1, (a, b) => Math.abs(a - X) < dw + 0.5 && b < dh + 1.5);
  addWall(V3(X, -1, -Z - 0.17), V3(-1, 0, 0), V3(0, 1, 0), V3(0, 0, -1), W, (a) => top(X - a, -Z) + 1);
  addWall(V3(X + 0.17, -1, Z), V3(0, 0, -1), V3(0, 1, 0), V3(1, 0, 0), D, (a) => top(X, Z - a) + 1 - (a < 2 ? 2 : 0));
  addWall(V3(-X - 0.17, -1, -Z), V3(0, 0, 1), V3(0, 1, 0), V3(-1, 0, 0), D, (a) => top(-X, a - Z) + 1 - (a > D - 2 ? 2 : 0));
  const inst = new THREE.InstancedMesh(cellGeo, glass, cells.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), zAxis = V3(0, 0, 1);
  cells.forEach((p, k) => {
    q.setFromUnitVectors(zAxis, cellFaces[k]);
    m4.compose(p.add(V3(0, 0, -4)), q, V3(1, 1, 1));
    inst.setMatrixAt(k, m4);
    inst.setColorAt(k, c.set(palette[Math.floor(kit.rand() * palette.length)]));
  });
  inst.castShadow = true; inst.receiveShadow = true;
  g.add(inst);
  // Forecourt by the harbour.
  g.add(M(new THREE.BoxGeometry(44, 0.3, 16), std(0x3a3c3f, 0.85), 0, 0.15, 15));
  harpaInterior(g, kit, (x, z) => top(x, z + 4));
  return g;
}

export function buildSunVoyager() {
  const g = new THREE.Group();
  const steel = std(0xd3d8dc, 0.18, 1);
  const granite = std(0x45474a, 0.7);
  g.add(M(new THREE.CylinderGeometry(4.2, 4.6, 0.7, 40), granite, 0, 0.35, 0));
  const tube = (pts, r = 0.16) => M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), 48, r, 10), steel);
  g.add(tube([[-5.2, 2.2, 0], [-3, 1.1, 0], [0, 0.9, 0], [3, 1.1, 0], [5.4, 2.0, 0]], 0.24)); // keel
  g.add(tube([[5.4, 2.0, 0], [6.4, 3.2, 0], [7.2, 5.4, 0]], 0.18)); // bow
  g.add(tube([[-5.2, 2.2, 0], [-6.0, 3.6, 0], [-6.4, 5.0, 0]], 0.16)); // stern
  for (let i = 0; i < 7; i++) {
    const x = -3.6 + i * 1.2;
    for (const sz of [-1, 1]) g.add(tube([[x, 1.0, 0], [x + 0.2, 1.7, sz * 0.9], [x + 0.5, 2.9 + i * 0.08, sz * 1.5]], 0.09));
  }
  for (const [x, lean] of [[-1.2, -0.3], [0.6, 0.1], [2.2, 0.35]]) g.add(tube([[x, 1.0, 0], [x + lean, 3.2, 0], [x + lean * 2, 5.6, 0]], 0.08));
  for (const x of [-2.2, 2.2]) g.add(M(new THREE.CylinderGeometry(0.2, 0.2, 1.0, 10), steel, x, 0.9, 0));
  g.rotation.y = Math.PI / 2;
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}

export function buildPerlan(kit) {
  const g = new THREE.Group();
  const hill = knoll(kit, { top: 8, topR: 9, R: 34, color: 0x4f5d36 });
  g.add(hill.mesh);
  // Trees on the slopes.
  for (let i = 0; i < 46; i++) {
    const a = kit.rand() * Math.PI * 2, r = 15 + kit.rand() * 17;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const kind = kit.rand() < 0.45 ? 'spruce' : 'birch';
    kit.plant(x, z, kind, 0.5 + kit.rand() * 0.35, hill.heightAt(x, z));
  }
  const tankMat = std(0xb9c0c6, 0.35, 0.65);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const t = M(new THREE.CylinderGeometry(3.1, 3.1, 9, 28), tankMat, Math.cos(a) * 7.4, 12.5, Math.sin(a) * 7.4);
    t.userData.solid = true;
    g.add(t);
  }
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xa9cad8, metalness: 0.4, roughness: 0.05, transparent: true, opacity: 0.6, clearcoat: 1, emissive: 0xffd8a0, emissiveIntensity: 0 });
  kit.nightLit(glass, 0.6);
  g.add(M(new THREE.SphereGeometry(9.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glass, 0, 17, 0));
  const frame = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(9.66, 20, 9, 0, Math.PI * 2, 0, Math.PI / 2)), new THREE.LineBasicMaterial({ color: 0xd8dde1 }));
  frame.position.y = 17;
  g.add(frame);
  return g;
}

// ---------- Hot water ----------
export function buildBlueLagoon(kit) {
  const g = new THREE.Group();
  const milky = createWaterMaterial(0x9fd8d8, { roughness: 0.3, ripple: 0.3, shallow: [0.58, 0.84, 0.84], deep: [0.36, 0.7, 0.74], clarity: 0.05, foam: 0.15, depthAware: false, glow: 0.12 });
  const lava = std(0x1c1d1f, 0.9);
  const pools = [[0, -6, 14, 8], [-16, -14, 8, 6], [14, -16, 9, 5]];
  for (const [cx, cz, rx, rz] of pools) {
    const s = new THREE.Shape();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2, w = 1 + 0.14 * Math.sin(a * 3 + cx) + 0.08 * Math.sin(a * 7);
      const x = Math.cos(a) * rx * w, y = Math.sin(a) * rz * w;
      i ? s.lineTo(x, y) : s.moveTo(x, y);
    }
    const geo = new THREE.ShapeGeometry(s);
    geo.rotateX(-Math.PI / 2);
    let top = -1e9;
    for (let k = 0; k < 8; k++) top = Math.max(top, kit.ground(cx + Math.cos(k) * rx, cz + Math.sin(k) * rz));
    const pool = M(geo, milky, cx, top + 0.25, cz);
    g.add(pool);
    kit.bath(cx, cz, rx, rz, top + 0.25);
    // Black lava rim around the pool.
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2, w = 1.05 + kit.rand() * 0.15;
      const r = M(lump(0.7 + kit.rand() * 1.4, kit.rand, 0.6), lava, cx + Math.cos(a) * rx * w, top + 0.2, cz + Math.sin(a) * rz * w);
      g.add(r);
    }
    const steam = kit.makeMist(60, rx * 1.6, 7);
    steam.material = steam.material.clone();
    steam.material.opacity = 0.18;
    steam.material.size = 6;
    steam.position.set(cx, top + 0.4, cz);
    g.add(steam);
    kit.steam(steam);
  }
  // Boardwalk and a low turf-roofed building.
  const wood = std(0x6b5137, 0.85);
  g.add(M(new THREE.BoxGeometry(2.2, 0.3, 20), wood, 6, kit.ground(6, -2) + 0.5, -2));
  const hall = M(new THREE.BoxGeometry(16, 4, 7), std(0x26292c, 0.6, 0.2), -4, kit.ground(-4, -32) + 2, -32);
  hall.userData.solid = true;
  g.add(hall);
  g.add(M(new THREE.BoxGeometry(17, 0.8, 8), std(0x4f6233, 0.95), -4, kit.ground(-4, -32) + 4.3, -32));
  return g;
}

export function buildKerid(kit) {
  const K = KERID, g = new THREE.Group();
  const c = Math.cos(K.rot), sr = Math.sin(K.rot);
  // Crater coordinates (angle a, radius u) to the landmark's local frame.
  const toLocal = (u, a) => {
    const w = keridWob(a), cx = u * w * K.rx * Math.cos(a), cz = u * w * K.rz * Math.sin(a);
    const dx = cx * c + cz * sr, dz = -cx * sr + cz * c;               // crater frame to world offset
    const wx = K.x + dx - kit.lmX, wz = K.z + dz - kit.lmZ;           // offset from the landmark
    return [wx * kit.cs - wz * kit.sn, wx * kit.sn + wz * kit.cs];    // world offset to local
  };
  const hash = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
  const nz = (x, z) => Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) * Math.sin(z * 0.17 - x * 0.07) * 0.5 + 0.5;
  // Out to just past the rim. Beyond it the land itself, already shaped to the crater, shows
  // through: the surface used to run on to nearly twice the crater's size as one flat moss green,
  // a bright lawn round it in every season, even with snow on the fields.
  const NR = 52, NS = 140, U0 = 0.34, U1 = 0.98;
  const pos = [], col = [], idx = [], C = new THREE.Color();
  const red = new THREE.Color(0.47, 0.19, 0.13), brown = new THREE.Color(0.33, 0.19, 0.13), moss = new THREE.Color(0.33, 0.43, 0.19);
  const lichen = new THREE.Color(0.5, 0.52, 0.42), ledge = new THREE.Color(0.2, 0.19, 0.17), scree = new THREE.Color(0.4, 0.3, 0.22), path = new THREE.Color(0.55, 0.24, 0.15);
  for (let i = 0; i <= NR; i++) {
    const u = U0 + (U1 - U0) * (i / NR);
    for (let j = 0; j <= NS; j++) {
      const a = (j / NS) * Math.PI * 2;
      const [lx, lz] = toLocal(u, a);
      const n = nz(lx, lz), streak = Math.sin(a * 46 + Math.sin(a * 9) * 4) * 0.5 + 0.5;
      // Height: the shared profile, roughened on the walls, then laid onto the land at the edge.
      let y = K.base + keridProfile(u) - kit.baseY;
      if (u > 0.47 && u < 0.8) y += (n - 0.5) * 1.6 + (streak - 0.5) * 0.5;
      // Past the rim the land is already shaped to the crater (terrain.js): the surface lies on
      // it, so nothing drives beneath it. (Blended separately, it rose up to 7 m above the land on
      // the outer slope, and cars drove along inside the grass.)
      const land = kit.ground(lx, lz) + 0.12;
      if (u >= 0.84) y = land - 0.32 * THREE.MathUtils.smoothstep(u, 0.9, 0.98); // its edge sinks under the land

      pos.push(lx, y, lz);
      // Colour: scree apron, red scoria walls with moss and scree streaks, a dark ledge band,
      // the red rim path, then mossy ground outside.
      if (u < 0.47) C.copy(scree).lerp(brown, n * 0.5).multiplyScalar(0.8 + hash(lx, lz) * 0.35);
      else if (u < 0.8) {
        C.copy(red).lerp(brown, smoothstep01(streak) * 0.55 + n * 0.25);
        const m = THREE.MathUtils.smoothstep(nz(lx * 1.7 + 40, lz * 1.7), 0.55, 0.75) * (0.45 + 0.55 * THREE.MathUtils.smoothstep(u, 0.55, 0.78));
        C.lerp(moss, m);
        if (u > 0.7 && u < 0.77) C.lerp(ledge, 0.65 * (0.6 + 0.4 * n));
        C.multiplyScalar(0.85 + hash(lx, lz) * 0.25);
      } else if (u < 0.86) C.copy(Math.abs(u - 0.83) < 0.012 ? path : moss).lerp(lichen, n * 0.3);
      else C.copy(moss).lerp(lichen, nz(lx * 2, lz * 2) * 0.45).multiplyScalar(0.85 + hash(lx, lz) * 0.2);
      C.convertSRGBToLinear();
      col.push(C.r, C.g, C.b);
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) { const a0 = i * (NS + 1) + j, b0 = a0 + NS + 1; idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0); } // facing up: ground, not a roof
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const surf = M(geo, std(0xffffff, 0.95, 0, { vertexColors: true, side: THREE.DoubleSide }));
  g.add(surf);
  // The teal lake, filling the floor inside the scree apron.
  const lakeY = K.base - 17.8 - kit.baseY, lp = [0, lakeY, 0], li = [];
  const [cx0, cz0] = toLocal(0, 0); lp[0] = cx0; lp[2] = cz0;
  for (let j = 0; j <= 96; j++) { const [x, z] = toLocal(0.42, (j / 96) * Math.PI * 2); lp.push(x, lakeY, z); if (j) li.push(0, j, j + 1); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setIndex(li); lg.computeVertexNormals();
  const water = createWaterMaterial(0x1d5f58, { roughness: 0.18, ripple: 0.3, shallow: [0.1, 0.42, 0.36], deep: [0.02, 0.16, 0.15], clarity: 0.3, foam: 0.08, depthAware: false });
  water.side = THREE.DoubleSide;
  g.add(M(lg, water));
  // Boulders on the scree apron and along the ledges.
  const rock = std(0x4a3c34, 0.95);
  for (let k = 0; k < 46; k++) {
    const u = k < 30 ? 0.42 + kit.rand() * 0.06 : 0.7 + kit.rand() * 0.06, a = kit.rand() * Math.PI * 2;
    const [x, z] = toLocal(u, a);
    const s = 0.5 + kit.rand() * 1.3;
    const b = M(new THREE.DodecahedronGeometry(s, 0), rock, x, K.base + keridProfile(u) - kit.baseY + s * 0.3, z);
    b.rotation.set(kit.rand() * 3, kit.rand() * 3, kit.rand() * 3); b.scale.y = 0.65; g.add(b);
  }
  return g;
}
const smoothstep01 = (x) => x * x * (3 - 2 * x);

export function buildHverir(kit) {
  const g = new THREE.Group();
  // Mineral-stained ground: orange, ochre, sulphur yellow and grey. A fine ring mesh so it
  // follows every dip in the land, tucked under the road where it reaches one.
  const geo = new THREE.RingGeometry(0.01, 32, 48, 24);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, kit.ground(x, z) + (kit.roadDist(x, z) < 6.5 ? -0.4 : 0.12));
    const n = Math.sin(x * 0.31) * Math.sin(z * 0.27) * 0.5 + 0.5, m = Math.sin(x * 0.9 + z * 0.6) * 0.5 + 0.5;
    c.setRGB(0.72, 0.42, 0.2).lerp(new THREE.Color(0.8, 0.66, 0.32), n).lerp(new THREE.Color(0.55, 0.52, 0.5), m * 0.35);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const ground = M(geo, std(0xffffff, 0.95, 0, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2 }));
  ground.userData.notGround = true; // paint on the land, not a shape to climb
  g.add(ground);
  // Steaming fumarole cairns.
  const stone = std(0x8b7c62, 0.9);
  for (const [x, z, h] of [[-10, -8, 3.5], [6, -14, 2.6], [14, 2, 3], [-4, 6, 2.2]]) {
    const cairn = M(new THREE.ConeGeometry(2.2, h, 9, 3), stone, x, kit.ground(x, z) + h / 2, z);
    g.add(cairn);
    const s = kit.makeMist(70, 1.6, 16);
    s.material = s.material.clone(); s.material.opacity = 0.3; s.material.size = 4.5;
    s.position.set(x, kit.ground(x, z) + h, z);
    g.add(s); kit.steam(s, 1.6);
  }
  // Bubbling mud pots.
  const mud = std(0x5d625f, 0.35);
  const bubbles = [];
  for (const [x, z] of [[2, -4], [-6, -2], [9, -6], [-1, 10]]) {
    const y = kit.ground(x, z) + 0.15;
    g.add(M(new THREE.CircleGeometry(1.8, 20).rotateX(-Math.PI / 2), mud, x, y, z));
    for (let k = 0; k < 3; k++) {
      const b = M(new THREE.SphereGeometry(0.3, 10, 8), mud, x + (kit.rand() - 0.5) * 2, y, z + (kit.rand() - 0.5) * 2);
      b.userData.phase = kit.rand() * 6;
      b.userData.dynamic = true;
      bubbles.push(b);
      g.add(b);
    }
  }
  kit.update((dt, t) => {
    for (const b of bubbles) { const s = Math.max(0, Math.sin(t * 1.7 + b.userData.phase)); b.scale.setScalar(0.2 + s * 1.2); }
  });
  return g;
}

export function buildHveravellir(kit) {
  const g = new THREE.Group();
  const sinter = std(0xe2ddcf, 0.8);
  const hot = createWaterMaterial(0x39b4d6, { roughness: 0.1, ripple: 0.2, shallow: [0.3, 0.75, 0.85], deep: [0.05, 0.4, 0.6], clarity: 0.2, foam: 0, depthAware: false, glow: 0.18 });
  for (const [x, z, r] of [[0, -6, 3], [-8, -12, 2], [7, -14, 2.4]]) {
    const y = kit.ground(x, z);
    g.add(poolBank(kit, x, z, r, y + 0.52));
    g.add(M(poolStones(kit, x, z, r, y + 0.52), sinter));
    kit.clearGrass(x, z, r + 1.2);
    const pool = M(new THREE.CircleGeometry(r + 0.6, 36), hot, x, y + 0.52, z);
    pool.rotation.x = -Math.PI / 2;
    g.add(pool);
    kit.bath(x, z, r, r, y + 0.52);
    const s = kit.makeMist(50, r, 9);
    s.material = s.material.clone(); s.material.opacity = 0.24; s.material.size = 4;
    s.position.set(x, y + 0.6, z);
    g.add(s); kit.steam(s, 0.8);
  }
  g.add(timberHouse(kit, 13, 6, { w: 5, d: 6.5, h: 3.2, wall: 0x6b3a28, roof: 0x3a3d42 }));
  return g;
}

// ---------- Geyser ----------
// Strokkur is built in geyser.js.

// ---------- Waterfalls ----------
// (Svartifoss, Goðafoss, Gljúfrabúi and Hengifoss are built in waterfalls.js.)

// ---------- Canyons and cliffs ----------
// Two mossy walls along a winding path, with a river between them.
function canyonWalls(kit, path, { wall = 18, gap = 7, moss = true, river = true }) {
  const g = new THREE.Group();
  const mat = std(0xffffff, 0.92, 0, { vertexColors: true });
  for (const side of [-1, 1]) {
    const pos = [], col = [], idx = [];
    const c = new THREE.Color();
    path.forEach((p, i) => {
      const q = path[Math.min(path.length - 1, i + 1)], o = path[Math.max(0, i - 1)];
      const dx = q.x - o.x, dz = q.z - o.z, L = Math.hypot(dx, dz) || 1;
      const nx = -dz / L * side, nz = dx / L * side;
      const top = wall + Math.sin(i * 0.9 + side) * 2 + kit.rand() * 1.5;
      const prof = [[gap / 2, -2], [gap / 2 + 0.6, top * 0.5], [gap / 2 + 1.0, top], [gap / 2 + 9, top + 0.5], [gap / 2 + 22, -1]];
      for (const [off, y] of prof) {
        const base = kit.ground(p.x + nx * off, p.z + nz * off);
        pos.push(p.x + nx * off, Math.max(base, 0) + y * (y > 0 ? 1 : 0) + Math.min(0, y), p.z + nz * off);
        const mossy = moss && (y >= top - 0.01 || Math.sin(i * 2.1 + y) > 0.35);
        c.setRGB(0.2, 0.2, 0.19);
        if (mossy) c.setRGB(0.3, 0.42, 0.17);
        col.push(c.r, c.g, c.b);
      }
      if (i < path.length - 1) for (let k = 0; k < 4; k++) { const a = i * 5 + k, b = a + 5; side > 0 ? idx.push(a, a + 1, b, a + 1, b + 1, b) : idx.push(a, b, a + 1, a + 1, b, b + 1); }
      // Invisible blocker so the car cannot drive through the wall.
      if (i % 2 === 0) {
        const blk = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 3));
        blk.visible = false;
        blk.position.set(p.x + nx * (gap / 2 + 2), 1, p.z + nz * (gap / 2 + 2));
        blk.userData.solid = true;
        g.add(blk);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(M(geo, mat));
  }
  if (river) {
    const pts = path.map((p, i) => ({ x: p.x, y: kit.ground(p.x, p.z) + 0.35 + (path.length - i) * 0.04, z: p.z }));
    g.add(M(riverGeometry(pts, gap * 0.85), createRiverMaterial({ shallow: [0.2, 0.42, 0.4], deep: [0.04, 0.13, 0.14], speed: 2 })));
  }
  return g;
}

export function buildFjadrargljufur(kit) {
  const path = [];
  for (let i = 0; i <= 30; i++) path.push({ x: Math.sin(i * 0.28) * 7, z: -8 - i * 3.4 });
  return canyonWalls(kit, path, { wall: 20, gap: 8 });
}

export function buildAsbyrgi(kit) {
  const g = new THREE.Group();
  const R = 28;
  // The horseshoe's cliffs and the island Eyjan (nature.js).
  g.add(buildAsbyrgiRock(kit));
  // Birch woods on the canyon floor.
  for (let i = 0; i < 90; i++) {
    const a = (kit.rand() - 0.5) * 3.6, r = Math.sqrt(kit.rand()) * R * 0.82;
    const x = Math.sin(a) * r, z = -Math.cos(a) * r * 0.85 - 24;
    if (Math.abs(x) < 4.8 && z > -24 && z < 4) continue; // not on Eyjan
    if (Math.hypot(x, z + 58) < 8) continue; // nor in the pond
    kit.plant(x, z, kit.rand() < 0.25 ? 'shrub' : 'birch', 0.55 + kit.rand() * 0.45);
  }
  const pond = M(new THREE.CircleGeometry(6, 28), createWaterMaterial(0x203d38, { shallow: [0.2, 0.36, 0.3], deep: [0.03, 0.1, 0.09], foam: 0.3, bowl: 1.5 }), 0, kit.ground(0, -58) + 0.3, -58);
  pond.rotation.x = -Math.PI / 2;
  g.add(pond);
  return g;
}

// Dyrhólaey is built in nature.js.

// A glacier tongue: a lobe of ice laid on the land, lens-shaped across (thickest down its middle,
// thinning to nothing at its margins, which run down into the ground under grey moraine grit),
// thickening up the valley from a steep, rounded snout, its surface crossed by blue crevasses and
// folded bands of black ash, dirtiest near the snout and the edges. It was a stretched box: a white
// block with flat sides standing on the field. s: its scale (Sólheimajökull is a smaller tongue).
// It is drawn with the land's own shader as glacier ice (the blue mask), so the ice, its grit and the
// snow on it are the same as the ice cap it comes down from, and its margins fade into the land.
function glacierTongue(kit, s = 1) {
  const W = 58 * s, L = 140 * s, HMAX = 9 * s, z0 = -8 * s; // half-widths come from W; z runs back from the snout at z0
  const NX = 60, NZ = 150, pos = [], col = [], idx = [], ss = THREE.MathUtils.smoothstep;
  const nz = (x, z) => Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) * Math.sin(z * 0.17 - x * 0.07) * 0.5 + 0.5;
  const ph = [kit.rand() * 6, kit.rand() * 6, kit.rand() * 6];
  // The ice fills its valley: down the middle it follows the ground, never dipping on the way down, and
  // from side to side it lies nearly level, meeting the hillsides where they rise through it.
  const mid = [];
  for (let j = 0; j <= NZ; j++) { const v = Math.pow(j / NZ, 1.15), z = z0 - v * L, x = Math.sin(v * 5) * 3 * s; mid.push(Math.max(kit.ground(x, z), j ? mid[j - 1] : -1e9)); }
  // The snout is lobed and ragged, not a straight end; the sides wander.
  const wander = (v, sd) => Math.sin(v * 9 + ph[0] + sd * 2) * 2.2 + Math.sin(v * 23 + ph[1] * sd) * 1.1;
  for (let j = 0; j <= NZ; j++) {
    const v = Math.pow(j / NZ, 1.15);
    const half = (W / 2) * (0.6 + 0.6 * Math.pow(v, 0.7));
    for (let i = 0; i <= NX; i++) {
      const u = (i / NX) * 2 - 1;
      const x = u * half + Math.sin(v * 5) * 3 * s + (wander(v, u < 0 ? -1 : 1) * Math.abs(u)) * s;
      const lobe = (Math.sin(u * 4.2 + ph[2]) * 2.4 + Math.sin(u * 9.5 + ph[1]) * 1.1) * s * (1 - ss(v, 0, 0.2)) + u * u * -9 * s * (1 - ss(v, 0, 0.4));
      const z = z0 - v * L + lobe;
      const thick = HMAX * (1 - Math.exp(-v * 4)) * (0.55 + 0.45 * v) * (1 - ss(v, 0.6, 1.0) * 0.95);
      const across = Math.sqrt(Math.max(0, 1 - u * u)), body = Math.pow(across, 1.4);
      // Crevasses: arcs across the flow, bowed down the valley (the middle moves fastest), in fields
      // where the ice is stretched, and splayed near the margins. Between them the ice stands in
      // blocks (seracs), highest over the steep front.
      const q = z / s - u * u * 7 + nz(x * 0.5 / s, z * 0.3 / s) * 3, field = ss(nz(x * 0.13 / s + 7, z * 0.07 / s), 0.35, 0.7);
      const cr = Math.pow(1 - Math.abs(Math.sin(q * 0.52)), 5) * (0.35 + 0.65 * field);
      const cross = Math.pow(1 - Math.abs(Math.sin(x * 0.42 / s + nz(z * 0.2, x * 0.3) * 4)), 6) * field;
      const rough = (nz(x * 1.7 / s, z * 1.5 / s) - 0.5) * 1.3 + (nz(x * 4.1 / s + 3, z * 3.7 / s) - 0.5) * 0.5;
      const g0 = kit.ground(x, z), bed = g0 + THREE.MathUtils.clamp(mid[j] - g0, -3, 2.5) * 0.7 * body;
      let y = bed - 0.9 * s + (thick + 0.9 * s) * body + (rough - Math.max(cr * 3.4, cross * 2.4)) * s * body * ss(v, 0.01, 0.1);
      if (i === 0 || i === NX || j === NZ) y = g0 - 1.5 * s; // margins and back edge under the land
      pos.push(x, y, z);
      // Ice, giving way to dark till and grit at the margins, the snout and along the medial moraine.
      const edge = Math.max(1 - ss(across, 0.25, 0.62), (1 - ss(v, 0.0, 0.16 + 0.1 * nz(x * 2, z))) * (0.45 + 0.4 * nz(x * 1.3 + 4, z * 0.9)));
      const medial = Math.exp(-(((x / s) - 5 - Math.sin(v * 6) * 3) ** 2) / 2.2) * 0.35 * ss(nz(x * 1.1, z * 0.9), 0.3, 0.8);
      const till = Math.min(1, Math.max(edge * 0.92, medial));
      col.push(till * 0.5 + (1 - till) * Math.min(0.75, Math.max(cr, cross) * 0.95), 0, (1 - till) * (1 - 0.35 * Math.max(cr, cross)));
    }
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const ice = M(geo, rockMaterial());
  ice.userData.keepShape = true;
  return ice;
}

export function buildSkaftafell(kit, s = 1) {
  const g = new THREE.Group();
  g.add(glacierTongue(kit, s));
  // The terminal moraine: rubble the ice has pushed up in front of it, a few big blocks among many
  // small ones, in a broken arc sunk into the ground. (It was a string of equal boulders.)
  const moraine = std(0x4a4845, 0.95), geos = [], z0m = -4 * s;
  for (let i = 0; i < 150; i++) {
    const u = (kit.rand() * 2 - 1) * (0.7 + kit.rand() * 0.35), x = u * 18 * s, z = (-6 + kit.rand() * kit.rand() * 13 - u * u * 8) * s;
    const size = (0.18 + Math.pow(kit.rand(), 4) * 1.5) * s;
    if (kit.roadDist(x, z) < 6 + size) continue;
    if (kit.ground(x, z) > kit.ground(0, z0m) + 5 * s) continue; // not up the next hillside
    const b = lump(size, kit.rand, 0.35 + kit.rand() * 0.3); b.rotateY(kit.rand() * 6); b.scale(1, 0.7, 0.8 + kit.rand() * 0.5);
    b.translate(x, kit.ground(x, z) - size * 0.1, z); geos.push(b);
  }
  g.add(M(mergeGeometries(geos), moraine));
  const wood = std(0x6b4e32, 0.85);
  g.add(M(new THREE.BoxGeometry(0.25, 2.6, 0.25), wood, 6, kit.ground(6, 8) + 1.3, 8));
  g.add(M(new THREE.BoxGeometry(2.6, 0.9, 0.12), wood, 6, kit.ground(6, 8) + 2.4, 8));
  return g;
}

// ---------- Beaches and lava ----------
export function iceMaterial(quality) {
  // Glassy glacier ice (ice.js): see-through face on, mirror-bright at a glancing angle, milky
  // where air is trapped and glinting as you move.
  return glacierIceMaterial({ quality, clear: 0.58 });
}

export function buildDiamondBeach(kit) {
  const g = new THREE.Group();
  const mats = [iceMaterial(kit.quality), iceMaterial(kit.quality)];
  mats[1].emissive.set(0x0d2c4a); // a second, deeper blue
  mats.forEach((m) => kit.auroraLit(m, 0.5));
  for (let i = 0, tries = 0; i < 46 && tries < 400; tries++) {
    const s = 0.25 + Math.pow(kit.rand(), 2.5) * 1.1;
    const x = (kit.rand() - 0.5) * 80, z = 2 + kit.rand() * 10;
    if (kit.roadDist(x, z) < 8 + s * 1.5 || kit.ground(x, z) < -0.3) continue;
    i++;
    const m = M(kit.iceGeometry(s, kit.rand), mats[i % 2], x, kit.ground(x, z) + s * 0.2, z);
    m.rotation.set((kit.rand() - 0.5) * 0.5, kit.rand() * 6, (kit.rand() - 0.5) * 0.5);
    if (s > 0.8) m.userData.solidCircle = s * 0.9;
    g.add(m);
  }
  return g;
}

export function buildEldhraun(kit) {
  // Thick woolly moss over lava hummocks, with dark rock showing through here and there.
  const count = kit.quality === 'low' ? 160 : 320;
  const geo = lump(1, kit.rand, 0.55, 1);
  const inst = new THREE.InstancedMesh(geo, std(0xffffff, 0.98), count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = kit.rand() * Math.PI * 2, r = Math.sqrt(kit.rand()) * 34;
    let x = Math.cos(a) * r, z = Math.sin(a) * r - 18;
    const s = 0.9 + kit.rand() * 2.2;
    // Keep the hummocks, edge and all, off the road and its shoulder: pull any that reach it
    // back toward the middle of the field.
    for (let k = 0; k < 8 && kit.roadDist(x, z) < 7 + s * 1.4; k++) { x *= 0.8; z = (z + 18) * 0.8 - 18; }
    v.set(x, kit.ground(x, z) + s * 0.15, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), kit.rand() * 6);
    sc.set(s * (1 + kit.rand() * 0.4), s * 0.7, s);
    m4.compose(v, q, sc);
    inst.setMatrixAt(i, m4);
    // The realistic look reads these as the display colours they were picked as (deep grey-green
    // moss); the classic look keeps its paler mounds.
    const cs = HD.on ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
    c.setRGB(0.52, 0.56, 0.42, cs).lerp(new THREE.Color().setRGB(0.62, 0.66, 0.5, cs), kit.rand());
    if (kit.rand() < 0.12) c.setRGB(0.15, 0.15, 0.14, cs);
    inst.setColorAt(i, c);
  }
  inst.receiveShadow = true;
  inst.castShadow = true;
  const g = new THREE.Group();
  g.add(inst);
  const wood = std(0x6b5137, 0.85);
  for (let i = 0; i < 12; i++) g.add(M(new THREE.BoxGeometry(1.6, 0.2, 2.2), wood, Math.sin(i * 0.3) * 2, kit.ground(Math.sin(i * 0.3) * 2, 4 - i * 2.2) + 0.5, 4 - i * 2.2));
  return g;
}

// ---------- Churches ----------
// Built in archkit.js: Vík's (and Ísafjörður's) white church with lancet windows, a red roof and a
// front tower under a four-sided spire; Húsavík's cross-shaped chalet-style timber church.
export function buildChurch(kit, { hill = 8, roof = 0xa3281e, scale = 1, walls = 0xf2f0ea, style = 'town' } = {}) {
  const g = new THREE.Group();
  if (hill > 0) g.add(knoll(kit, { top: hill, topR: 7, R: 20, color: 0x5b6a3a }).mesh);
  const c = new THREE.Group();
  c.position.y = hill;
  c.scale.setScalar(scale);
  if (style === 'husavik') husavikChurch(kit, c);
  else townChurch(kit, c, { roof, walls });
  g.add(c);
  return g;
}
