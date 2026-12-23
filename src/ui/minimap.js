import { BOUNDS, heightAt, waterLevelAt, glacierMask, roadPaths, snowBlanketAt } from '../world/terrain.js';
import { surfaceUniforms } from '../world/materials.js';
import { PLACES } from '../world/geo.js';
import { store } from '../storage.js';
import { haptics } from './haptics.js';

const $ = (id) => document.getElementById(id);
const W = BOUNDS.maxX - BOUNDS.minX, H = BOUNDS.maxZ - BOUNDS.minZ;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const sat = (x) => Math.max(0, Math.min(1, x));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const OCEAN = '#0c1c2a';

// Paint the island: terrain colour, hill shading, ice, water and roads. Rows are painted in
// slices; paintIsland() does it all at once, paintIslandSlowly() spreads it over idle time.
function islandPainter(px) {
  const w = px, h = Math.round(px * (H / W));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const snowLine = surfaceUniforms.uSnowLine.value;
  const sx = W / w, sz = H / h;
  const rows = (j0, j1) => {
    for (let j = j0; j < j1; j++) {
      for (let i = 0; i < w; i++) {
        const x = BOUNDS.minX + (i + 0.5) * sx, z = BOUNDS.minZ + (j + 0.5) * sz;
        const y = heightAt(x, z), wl = waterLevelAt(x, z);
        let col;
        if (y < wl - 0.05) {
          const deep = sat((wl - y) / 12);
          col = wl > 0.1 ? [38, 104, 112] : mix([28, 62, 82], [12, 28, 42], deep);
        } else {
          col = mix([196, 168, 110], [128, 110, 74], sat((y - 6) / 30));
          col = mix(col, [84, 76, 70], sat((y - 40) / 50));
          col = mix(col, [214, 220, 226], sat((y - snowLine - 25) / 30) * 0.85);
          col = mix(col, [222, 228, 234], snowBlanketAt(x, z) * 0.9);
          col = mix(col, [232, 240, 245], glacierMask(x, z));
          // Hill shade, light from the north west.
          const dx = heightAt(x + 4, z) - heightAt(x - 4, z), dz = heightAt(x, z + 4) - heightAt(x, z - 4);
          const k = Math.min(1.3, Math.max(0.6, 1 - (dx + dz) * 0.03));
          col = col.map((v) => v * k);
        }
        const o = (j * w + i) * 4;
        img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
      }
    }
  };
  const finish = () => {
    g.putImageData(img, 0, 0);
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const path of roadPaths) {
      g.beginPath();
      path.pts.forEach((p, k) => { const u = (p.x - BOUNDS.minX) / sx, v = (p.z - BOUNDS.minZ) / sz; k ? g.lineTo(u, v) : g.moveTo(u, v); });
      g.strokeStyle = 'rgba(20,24,28,0.55)'; g.lineWidth = Math.max(2, px / 260); g.setLineDash([]); g.stroke();
      g.strokeStyle = path.type === 'paved' ? '#f1ede2' : '#d7b57a'; g.lineWidth = Math.max(1, px / 520);
      g.setLineDash(path.type === 'paved' ? [] : [px / 120, px / 180]);
      g.stroke();
    }
    g.setLineDash([]);
    return c;
  };
  return { h, rows, finish };
}
function paintIsland(px) { const p = islandPainter(px); p.rows(0, p.h); return p.finish(); }
function paintIslandSlowly(px, done) {
  const p = islandPainter(px);
  let j = 0;
  const step = () => {
    const t0 = performance.now();
    while (j < p.h && performance.now() - t0 < 10) { p.rows(j, Math.min(p.h, j + 4)); j += 4; }
    if (j < p.h) setTimeout(step, 16); else done(p.finish());
  };
  setTimeout(step, 400);
}

const ease = (t) => 1 - Math.pow(1 - t, 3);

// The player's own colour on both maps, kept apart from the white and green landmark dots.
const ME = '#2f8fff', ROUTE = '#5fb0ff';

export class MapUI {
  constructor({ landmarks, stations = [], onTravel, onDrive, describe }) {
    this.landmarks = landmarks;
    this.stations = stations;
    this.onTravel = onTravel;
    this.onDrive = onDrive;
    this.describe = describe;
    this.route = null; // [{x, z}] while driving to a place
    this.dest = null;
    this.lead = null; // { x, z, name, when } while the radio has a clearing to offer (chase.js)
    this.mini = $('minimap-canvas');
    this.ctx = this.mini.getContext('2d');
    this.big = $('map-canvas');
    this.wrap = $('map-wrap');
    this.layer = $('map-markers');
    this.island = paintIsland(900);
    this.detail = null; // a sharper copy, painted in the background the first time the map opens
    this.view = 1230; // world units across the minimap
    this.timer = 0;
    this.v = null; // big map view: centre (cx, cz) and k, CSS pixels per world unit
    this.pins = [];
    $('minimap').addEventListener('click', () => this.open());
    this.bindGestures();
    $('map-zoom-in').addEventListener('click', () => this.zoomBy(1.8));
    $('map-zoom-out').addEventListener('click', () => this.zoomBy(1 / 1.8));
    $('map-reset').addEventListener('click', () => { haptics.play('select'); this.animateTo(this.fitView()); });
    $('map-locate').addEventListener('click', () => {
      if (!this.player) return;
      haptics.play('select');
      this.animateTo({ cx: this.player.x, cz: this.player.z, k: Math.max(this.v.k, this.fitK * 4) });
    });
    addEventListener('resize', () => { if ($('map').open) { this.size(); this.v = this.clampView(this.v); this.draw(); } });
    $('map-drive').addEventListener('click', () => { const s = this.sel; if (!s) return; haptics.play('medium'); $('map').close(); this.onDrive(s.x, s.z, s.label); });
    $('map-jump').addEventListener('click', () => { const s = this.sel; if (s) this.travel(s.x, s.z, s.named ? s.label : null, s.face); });
    $('map-pick-close').addEventListener('click', () => this.unpick());
  }

  // The season changed the snow: paint the island again in idle time, and the sharp copy when next opened.
  repaint() {
    const n = (this.repaintN = (this.repaintN || 0) + 1);
    paintIslandSlowly(900, (c) => { if (n !== this.repaintN) return; this.island = c; this.detail = null; if ($('map').open) this.draw(); });
  }

  travel(x, z, label, face) {
    haptics.play('medium');
    $('map').close();
    this.onTravel(x, z, label, face);
  }

  // A tap on the map picks a place; the card under it offers to drive there or jump there.
  pick(x, z, label, face) {
    haptics.play('select');
    const named = !!label;
    label ||= this.describe(x, z);
    this.sel = { x, z, label, named, face };
    $('map-pick-name').textContent = label;
    const d = this.player ? Math.hypot(x - this.player.x, z - this.player.z) : 0;
    $('map-pick-dist').textContent = d < 40 ? 'You are here' : d >= 1000 ? `${(d / 1000).toFixed(d >= 10000 ? 0 : 1)} km away` : `${Math.round(d / 10) * 10} m away`;
    $('map-drive').disabled = d < 40;
    $('map-pick').hidden = false;
    this.draw();
  }
  unpick() { this.sel = null; $('map-pick').hidden = true; this.draw(); }

  open() {
    this.sel = null;
    $('map-pick').hidden = true;
    $('map').showModal();
    if (!this.detail) paintIslandSlowly(2400, (c) => { this.detail = c; if ($('map').open) this.draw(); });
    this.buildPins();
    this.size();
    this.v = this.fitView();
    this.draw();
  }

  size() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.vw = this.wrap.clientWidth || 600; this.vh = this.wrap.clientHeight || 400;
    this.big.width = Math.round(this.vw * dpr); this.big.height = Math.round(this.vh * dpr);
    this.dpr = dpr;
    this.fitK = Math.min(this.vw / W, this.vh / H) * 0.94;
  }
  fitView() { return { cx: BOUNDS.minX + W / 2, cz: BOUNDS.minZ + H / 2, k: this.fitK }; }
  clampView(v) {
    const k = clamp(v.k, this.fitK, this.fitK * 8);
    // Keep some of the island on screen however far it is dragged.
    const hx = Math.max(0, W / 2 - this.vw / 2 / k) + W * 0.15, hz = Math.max(0, H / 2 - this.vh / 2 / k) + H * 0.15;
    const mx = BOUNDS.minX + W / 2, mz = BOUNDS.minZ + H / 2;
    return { k, cx: clamp(v.cx, mx - hx, mx + hx), cz: clamp(v.cz, mz - hz, mz + hz) };
  }
  toWorld(sx, sy, v = this.v) { return { x: v.cx + (sx - this.vw / 2) / v.k, z: v.cz + (sy - this.vh / 2) / v.k }; }

  // Zoom so the world point under screen point (sx, sy) stays put.
  zoomAt(sx, sy, k) {
    const p = this.toWorld(sx, sy);
    const nk = clamp(k, this.fitK, this.fitK * 8);
    this.v = this.clampView({ k: nk, cx: p.x - (sx - this.vw / 2) / nk, cz: p.z - (sy - this.vh / 2) / nk });
    this.draw();
  }
  zoomBy(f) {
    haptics.play('select');
    const k = clamp(this.v.k * f, this.fitK, this.fitK * 8);
    this.animateTo({ ...this.v, k });
  }
  animateTo(target) {
    const from = { ...this.v }, to = this.clampView(target), t0 = performance.now(), dur = 320;
    cancelAnimationFrame(this.anim);
    const tick = (now) => {
      const t = ease(Math.min(1, (now - t0) / dur));
      // Interpolate zoom in log space so it feels even.
      const k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * t);
      this.v = { k, cx: from.cx + (to.cx - from.cx) * t, cz: from.cz + (to.cz - from.cz) * t };
      this.draw();
      if (t < 1) this.anim = requestAnimationFrame(tick);
    };
    this.anim = requestAnimationFrame(tick);
  }

  bindGestures() {
    const pts = new Map();
    let start = null, moved = false;
    const local = (e) => { const r = this.wrap.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const begin = () => {
      const p = [...pts.values()];
      if (p.length === 1) start = { mode: 'pan', x: p[0].x, y: p[0].y, v: { ...this.v } };
      else if (p.length >= 2) {
        const mid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        start = { mode: 'pinch', d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, world: this.toWorld(mid.x, mid.y), v: { ...this.v } };
      }
    };
    this.wrap.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.map-tools, .map-pick')) return;
      cancelAnimationFrame(this.anim);
      if (!pts.size) moved = false;
      pts.set(e.pointerId, local(e));
      begin();
    });
    addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !start) return;
      pts.set(e.pointerId, local(e));
      const p = [...pts.values()];
      if (start.mode === 'pan' && p.length === 1) {
        const dx = p[0].x - start.x, dy = p[0].y - start.y;
        if (Math.hypot(dx, dy) > 6) moved = true;
        if (!moved) return;
        this.v = this.clampView({ k: start.v.k, cx: start.v.cx - dx / start.v.k, cz: start.v.cz - dy / start.v.k });
        this.draw();
      } else if (start.mode === 'pinch' && p.length >= 2) {
        moved = true;
        const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        const mid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        const k = clamp(start.v.k * d / start.d, this.fitK, this.fitK * 8);
        this.v = this.clampView({ k, cx: start.world.x - (mid.x - this.vw / 2) / k, cz: start.world.z - (mid.y - this.vh / 2) / k });
        this.draw();
      }
    });
    const end = (e) => {
      if (!pts.has(e.pointerId)) return;
      const at = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      // A tap on open ground (not a pin) picks that spot.
      if (!pts.size && !moved && e.type === 'pointerup' && e.target === this.big) {
        const w = this.toWorld(at.x, at.y);
        this.pick(w.x, w.z, null, false);
      }
      this.suppressClick = moved;
      if (pts.size) begin(); else start = null;
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    this.wrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = local(e);
      this.zoomAt(p.x, p.y, this.v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)));
    }, { passive: false });
  }

  buildPins() {
    this.layer.innerHTML = '';
    this.pins = [];
    // Which names show when zoomed out: the famous sights and the two cities first, then the
    // other places, then towns, then fuel stations; never two labels on top of each other.
    const FAMOUS = ['gullfoss', 'strokkur', 'thingvellir', 'jokulsarlon', 'kirkjufell', 'skogafoss', 'seljalandsfoss', 'reynisfjara', 'dettifoss', 'myvatn', 'bluelagoon', 'studlagil', 'landmannalaugar', 'dynjandi', 'godafoss'];
    const CITIES = ['Reykjavík', 'Akureyri', 'Reykjavik'];
    const add = (x, z, label, cls, face, pri = 2, text = label) => {
      const btn = document.createElement('button');
      btn.className = `map-pin ${cls}`;
      btn.innerHTML = `<span class="dot"></span><span class="label">${text}</span>`;
      btn.setAttribute('aria-label', `Choose ${label}`);
      btn.addEventListener('click', (e) => { e.stopPropagation(); if (this.suppressClick) return; this.pick(x, z, label, face); });
      this.layer.appendChild(btn);
      this.pins.push({ el: btn, x, z, pri, w: text.length * 6.6 + 18 });
    };
    // Towns first, so landmark pins sit on top; skip towns that would crowd a landmark.
    for (const p of PLACES) {
      if (this.landmarks.list.some((lm) => Math.hypot(lm.x - p.x, lm.z - p.z) < 60)) continue;
      add(p.x, p.z, p.name, 'is-town', false, CITIES.includes(p.name) ? 1 : 3);
    }
    for (const st of this.stations) add(st.x, st.z, `${st.name} fuel`, 'is-fuel', false, 4);
    for (const lm of this.landmarks.list) add(lm.x, lm.z, lm.name, store.data.stamps[lm.id] ? 'is-lm is-got' : 'is-lm', true, FAMOUS.includes(lm.id) ? 1 : 2);
    // The radio's clearing stands over the place's own pin, always named.
    if (this.lead) add(this.lead.x, this.lead.z, this.lead.name, 'is-chase', true, 0, `${this.lead.name}, clear ${this.lead.when}`);
    // Most important first, so they win any overlap.
    this.pins.sort((a, b) => a.pri - b.pri);
    const me = document.createElement('div');
    me.className = 'map-me';
    me.setAttribute('aria-hidden', 'true');
    me.innerHTML = '<i class="map-me-halo"></i><i class="map-me-arrow"></i><span class="map-me-label">You</span>';
    this.layer.appendChild(me);
    this.me = me;
    this.selEl = document.createElement('div');
    this.selEl.className = 'map-sel';
    this.selEl.setAttribute('aria-hidden', 'true');
    this.layer.appendChild(this.selEl);
  }

  draw() {
    if (!this.v) return;
    const { cx, cz, k } = this.v, dpr = this.dpr;
    const g = this.big.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = OCEAN;
    g.fillRect(0, 0, this.big.width, this.big.height);
    const img = this.detail && k > this.fitK * 1.2 ? this.detail : this.island;
    const left = cx - this.vw / 2 / k, top = cz - this.vh / 2 / k;
    const s = (k * W) / img.width;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.setTransform(s * dpr, 0, 0, s * dpr, -(left - BOUNDS.minX) * k * dpr, -(top - BOUNDS.minZ) * k * dpr);
    g.drawImage(img, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.route) this.strokeRoute(g, (x) => (x - left) * k * dpr, (z) => (z - top) * k * dpr, dpr, true);
    // Pins and labels. Each kind of place gets its name from a zoom level of its own (the famous
    // sights always, other places a little closer, towns closer still, fuel last), and a label that
    // would overlap one already placed waits until there is room. Labels fade in and out.
    const r = k / this.fitK, big = this.vw > 900 ? 0.6 : 0;
    const NAME_AT = { 0: 0, 1: 0, 2: 1.9 - big, 3: 3 - big, 4: 4.5 - big };
    const DOT_AT = { 0: 0, 1: 0, 2: 0, 3: 1.4, 4: 1.6 };
    const taken = [];
    const free = (a) => taken.every((b) => a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
    for (const p of this.pins) {
      const x = (p.x - left) * k, y = (p.z - top) * k;
      const off = x < -40 || y < -40 || x > this.vw + 40 || y > this.vh + 40 || r < DOT_AT[p.pri];
      p.el.style.visibility = off ? 'hidden' : '';
      if (off) continue;
      p.el.style.transform = `translate(${x}px, ${y}px)`;
      let named = r >= NAME_AT[p.pri];
      const box = { x1: x - 8, y1: y - 11, x2: x + 14 + p.w, y2: y + 11 };
      if (named && !free(box)) named = false;
      if (named) taken.push(box); else taken.push({ x1: x - 7, y1: y - 7, x2: x + 7, y2: y + 7 });
      if (p.named !== named) { p.named = named; p.el.classList.toggle('is-named', named); }
    }
    if (this.me && this.player) {
      const x = (this.player.x - left) * k, y = (this.player.z - top) * k;
      this.me.style.transform = `translate(${x}px, ${y}px)`;
      this.me.style.setProperty('--turn', `${-this.player.heading + Math.PI}rad`);
    }
    if (this.selEl) {
      const s = this.sel || this.dest;
      this.selEl.hidden = !s;
      if (s) this.selEl.style.transform = `translate(${(s.x - left) * k}px, ${(s.z - top) * k}px)`;
    }
  }

  // The route as a dark-cased blue line, like a satnav, ending in a ring at the destination.
  strokeRoute(g, X, Y, dpr, big) {
    const p = this.route;
    g.save();
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    p.forEach((q, i) => (i ? g.lineTo(X(q.x), Y(q.z)) : g.moveTo(X(q.x), Y(q.z))));
    g.strokeStyle = 'rgba(8,16,30,0.75)'; g.lineWidth = (big ? 7 : 6) * dpr; g.stroke();
    g.strokeStyle = ROUTE; g.lineWidth = (big ? 4 : 3.5) * dpr; g.stroke();
    g.restore();
  }

  // On computers the minimap is just the road: the roads around you as thin lines, heading up,
  // the stretch ahead in green and you as a small green arrow. Click it for the full map.
  drawLine(pos, heading) {
    const c = this.mini, g = this.ctx;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const cw = c.clientWidth || 220, ch = c.clientHeight || 170;
    if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); }
    const Wd = c.width, H = c.height, view = 1300, k = Wd / view;
    g.clearRect(0, 0, Wd, H);
    // You sit low in the frame, so more of the road ahead shows.
    const ox = Wd * 0.45, oy = H * 0.7, cs = Math.cos(heading), sn = Math.sin(heading);
    // World to frame, rotated so the way you face points up.
    const P = (x, z) => { const dx = x - pos.x, dz = z - pos.z; const r = dz * sn - dx * cs, f = dx * sn + dz * cs; return [ox + r * k, oy - f * k]; };
    const fwd = (x, z) => (x - pos.x) * sn + (z - pos.z) * cs;
    const near = view * 0.75;
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const path of roadPaths) {
      const pts = path.pts;
      let any = false;
      for (let i = 0; i < pts.length; i += 4) if (Math.abs(pts[i].x - pos.x) < near && Math.abs(pts[i].z - pos.z) < near) { any = true; break; }
      if (!any) continue;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        if (Math.abs(b.x - pos.x) > near || Math.abs(b.z - pos.z) > near) continue;
        const d = Math.hypot(b.x - pos.x, b.z - pos.z), f = fwd(b.x, b.z), ahead = f > 0 && d < 420 && Math.sqrt(Math.max(0, d * d - f * f)) < 90;
        const [u1, v1] = P(a.x, a.z), [u2, v2] = P(b.x, b.z);
        g.beginPath(); g.moveTo(u1, v1); g.lineTo(u2, v2);
        // Fade the lines towards the edges, so the map has no hard frame.
        const edge = Math.min(1, Math.max(0, 1.25 - d / (view * 0.55)));
        g.strokeStyle = ahead ? '#66dfb0' : `rgba(244,248,246,${((path.type === 'paved' ? 0.85 : 0.4) * edge).toFixed(2)})`;
        g.lineWidth = (ahead ? 3.4 : path.type === 'paved' ? 2.4 : 1.6) * dpr;
        g.stroke();
      }
    }
    if (this.route) {
      g.beginPath();
      this.route.forEach((q, i) => { const [u, v] = P(q.x, q.z); i ? g.lineTo(u, v) : g.moveTo(u, v); });
      g.strokeStyle = '#a2f6d3'; g.lineWidth = 3.6 * dpr; g.stroke();
    }
    for (const st of this.stations) {
      if (Math.abs(st.x - pos.x) > near || Math.abs(st.z - pos.z) > near) continue;
      const [u, v] = P(st.x, st.z), r = 3.5 * dpr;
      g.save(); g.translate(u, v); g.rotate(Math.PI / 4); g.fillStyle = '#ffbe5c'; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
    }
    const s = 9 * dpr;
    g.beginPath(); g.moveTo(ox, oy - s); g.lineTo(ox + s * 0.8, oy + s * 0.75); g.lineTo(ox, oy + s * 0.3); g.lineTo(ox - s * 0.8, oy + s * 0.75); g.closePath();
    g.fillStyle = '#66dfb0'; g.fill();
  }

  update(dt, pos, heading) {
    this.player = { x: pos.x, z: pos.z, heading };
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.1;
    if (this.lineMode) { this.drawLine(pos, heading); return; }
    const c = this.mini, g = this.ctx;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const css = c.clientWidth || 168;
    if (c.width !== Math.round(css * dpr)) { c.width = c.height = Math.round(css * dpr); }
    const S = c.width;
    const pxPerUnit = this.island.width / W;
    const src = this.view * pxPerUnit;
    const sx = (pos.x - BOUNDS.minX) * pxPerUnit - src / 2, sy = (pos.z - BOUNDS.minZ) * pxPerUnit - src / 2;
    g.fillStyle = OCEAN;
    g.fillRect(0, 0, S, S);
    g.drawImage(this.island, sx, sy, src, src, 0, 0, S, S);
    const k = S / this.view;
    // Landmarks nearby.
    for (const lm of this.landmarks.list) {
      const u = (lm.x - pos.x) * k + S / 2, v = (lm.z - pos.z) * k + S / 2;
      if (u < -10 || v < -10 || u > S + 10 || v > S + 10) continue;
      g.beginPath(); g.arc(u, v, 4.5 * dpr, 0, Math.PI * 2);
      g.fillStyle = store.data.stamps[lm.id] ? '#66dfb0' : '#ffffff';
      g.fill(); g.lineWidth = 1.5 * dpr; g.strokeStyle = '#0d1520'; g.stroke();
    }
    // Fuel stations: small amber squares.
    for (const st of this.stations) {
      const u = (st.x - pos.x) * k + S / 2, v = (st.z - pos.z) * k + S / 2;
      if (u < -10 || v < -10 || u > S + 10 || v > S + 10) continue;
      const r = 4.5 * dpr;
      g.beginPath(); g.roundRect(u - r, v - r, r * 2, r * 2, 2 * dpr);
      g.fillStyle = '#ffb547'; g.fill(); g.lineWidth = 1.5 * dpr; g.strokeStyle = '#0d1520'; g.stroke();
    }
    // Route and destination; a destination off the edge shows as a marker on the rim.
    if (this.route) this.strokeRoute(g, (x) => (x - pos.x) * k + S / 2, (z) => (z - pos.z) * k + S / 2, dpr, false);
    if (this.dest) {
      let u = (this.dest.x - pos.x) * k, v = (this.dest.z - pos.z) * k;
      const m = S / 2 - 9 * dpr, f = Math.max(Math.abs(u), Math.abs(v)) / m;
      if (f > 1) { u /= f; v /= f; }
      g.beginPath(); g.arc(u + S / 2, v + S / 2, 5.5 * dpr, 0, Math.PI * 2);
      g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 3 * dpr; g.strokeStyle = ME; g.stroke();
    }
    // Friends in the room (ui/together.js): a dot in their colour, a notch for their heading; on the
    // rim when off the edge, so you can always see which way they are.
    if (this.others) for (const o of this.others) {
      let u = (o.x - pos.x) * k, v = (o.z - pos.z) * k;
      const m = S / 2 - 8 * dpr, f = Math.max(Math.abs(u), Math.abs(v)) / m;
      if (f > 1) { u /= f; v /= f; }
      u += S / 2; v += S / 2;
      g.beginPath(); g.arc(u, v, 5.5 * dpr, 0, Math.PI * 2);
      g.fillStyle = o.color; g.fill(); g.lineWidth = 2 * dpr; g.strokeStyle = '#0d1520'; g.stroke();
      if (f <= 1) { g.beginPath(); g.moveTo(u + Math.sin(o.heading) * 9 * dpr, v + Math.cos(o.heading) * 9 * dpr); g.lineTo(u + Math.sin(o.heading) * 5.5 * dpr, v + Math.cos(o.heading) * 5.5 * dpr); g.lineWidth = 2.5 * dpr; g.strokeStyle = o.color; g.stroke(); }
    }
    // Player: a blue arrow with a white rim and a soft pulse, the one thing on the map that moves.
    g.save();
    g.translate(S / 2, S / 2);
    const pulse = (performance.now() / 1400) % 1;
    g.beginPath(); g.arc(0, 0, (9 + pulse * 9) * dpr, 0, Math.PI * 2);
    g.fillStyle = `rgba(47,143,255,${0.35 * (1 - pulse)})`; g.fill();
    g.beginPath(); g.arc(0, 0, 11 * dpr, 0, Math.PI * 2);
    g.fillStyle = 'rgba(47,143,255,0.22)'; g.fill();
    g.rotate(-heading + Math.PI);
    const s = 10 * dpr;
    g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.72, s * 0.8); g.lineTo(0, s * 0.38); g.lineTo(-s * 0.72, s * 0.8); g.closePath();
    g.lineJoin = 'round';
    g.lineWidth = 4.5 * dpr; g.strokeStyle = 'rgba(8,16,30,0.6)'; g.stroke();
    g.lineWidth = 2.5 * dpr; g.strokeStyle = '#ffffff'; g.stroke();
    g.fillStyle = ME; g.fill();
    g.restore();
    // North marker.
    g.fillStyle = 'rgba(13,21,32,0.75)';
    g.beginPath(); g.arc(S - 14 * dpr, 14 * dpr, 9 * dpr, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e7ecef'; g.font = `700 ${11 * dpr}px "Saira", system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', S - 14 * dpr, 14.5 * dpr);
  }
}
