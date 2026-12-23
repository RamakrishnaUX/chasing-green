// The aurora chase: the radio looks ahead over the island for a place where the clouds will part
// while the lights are out, and that you can reach in time. Nothing is staged: it reads the same
// clouds and activity that evaluate() will draw when you get there. The one kindness: real shows
// can be over in half a minute, so for someone who made it in time the show is held a while (hold).
import { CONFIG } from '../config.js';

const C = CONFIG.chase;

// The sky over the whole island for each step ahead (activity, darkness, moon): one list per look.
function timeline(forecast, clock) {
  const perSecond = clock.speed / CONFIG.time.secondsPerGameHour, out = [];
  for (let s = 0; s <= C.ahead; s += C.step) {
    const h = clock.gameHours + s * perSecond;
    out.push({ s, h, t: clock.realSeconds + s, ...forecast.skyAt(h, clock) });
  }
  return out;
}

// The stretches of time the lights show over a spot: [{ s0, s1, h0, h1, peak, kp }], in real
// seconds from now and in game hours.
function windows(forecast, sky, x, z) {
  const city = forecast.cityLight(x, z).overhead, out = [];
  let w = null;
  for (const m of sky) {
    const vis = m.kp < CONFIG.aurora.minKp || m.dark < 0.55 ? 0 : forecast.visAt(x, z, m.t, m, city);
    if (vis < C.minVis) { w = null; continue; }
    if (!w) out.push(w = { s0: m.s, h0: m.h, peak: 0, kp: 0 });
    w.s1 = m.s; w.h1 = m.h; w.peak = Math.max(w.peak, vis); w.kp = Math.max(w.kp, m.kp);
  }
  return out;
}

// The window at a place that someone arriving after `eta` real seconds can still enjoy.
function reachable(list, eta) {
  return list.find((w) => w.peak >= C.minPeak && w.s1 - Math.max(w.s0, eta) >= C.minLast && w.s1 - w.s0 >= C.minLast);
}

export const travelTime = (metres) => metres / C.pace;

// The best lead from here, or null. places: [{ id, name, x, z }]; road(place): metres by road.
export function findLead({ forecast, clock, from, places, road }) {
  if (clock.midnightSun) return null;
  const sky = timeline(forecast, clock);
  if (!sky.some((m) => m.kp >= CONFIG.aurora.minKp && m.dark >= 0.55)) return null;
  // Lights about to show right here: no reason to send anyone away.
  const here = windows(forecast, sky, from.x, from.z);
  const found = [];
  for (const p of places) {
    const d = Math.hypot(p.x - from.x, p.z - from.z);
    if (d < C.minDistance || d > C.maxDistance) continue;
    const list = windows(forecast, sky, p.x, p.z);
    const guess = travelTime(d * 1.35) + C.spare, w = reachable(list, guess);
    if (!w || here.some((v) => v.s0 <= w.s1 && v.s1 - v.s0 >= C.minLast)) continue;
    const lasts = w.s1 - Math.max(w.s0, guess), wait = Math.max(0, w.s0 - guess);
    found.push({ p, list, score: w.peak * 1.2 + Math.min(1, lasts / 120) - wait / 240 - d / 9000 });
  }
  found.sort((a, b) => b.score - a.score);
  // By road it can be much further than it looks: check the best few properly.
  for (const { p, list } of found.slice(0, 3)) {
    const metres = road(p), w = reachable(list, travelTime(metres) + C.spare);
    if (w) return { id: p.id, name: p.name, x: p.x, z: p.z, metres, bend: metres / Math.hypot(p.x - from.x, p.z - from.z), from: w.h0, until: w.h1, kp: w.kp, startsIn: w.s0 };
  }
  return null;
}

// The lead now open, from the radio's call to the end of the show. main.js says when it may call
// (canOffer) and draws what it finds.
export class Chase {
  constructor({ forecast, clock, places, road, onOffer, onLapse }) {
    Object.assign(this, { forecast, clock, places, road, onOffer, onLapse });
    this.lead = null;
    this.next = C.firstAfter; // real seconds, on the trip's own clock
    this.heldTo = 0; this.level = 0; this.kp = 0;
  }

  drop(wait = C.every) { this.lead = null; this.heldTo = 0; this.next = this.clock.realSeconds + wait; }
  isAt(p) { return !!this.lead && Math.hypot(p.x - this.lead.x, p.z - this.lead.z) < C.near; }
  get showing() { return this.heldTo > 0; }

  update(dt, pos, canOffer) {
    const { clock, forecast } = this, now = clock.realSeconds, L = this.lead;
    if (L) {
      // Another month, another sky (a room's seed) or a clock set back: the lead no longer means anything.
      if (L.month !== clock.month || L.seed !== forecast.seed || L.from - clock.gameHours > L.ahead + 0.5) this.drop();
      else if (this.heldTo) { if (now > this.heldTo) this.drop(); }
      else if (clock.gameHours > L.until) { this.drop(); this.onLapse(L); }
      // There in time: the show holds. By the game's clock, so sitting down to wait (time runs
      // faster) still ends in the lights at the hour the radio gave.
      else if (clock.gameHours >= L.from && this.isAt(pos)) { this.heldTo = now + C.hold; this.kp = Math.max(5, L.kp); }
    } else if (canOffer && now > this.next) {
      const found = findLead({ forecast, clock, from: pos, places: this.places(), road: (p) => this.road(pos, p) });
      this.next = now + (found ? 0 : 8);
      if (found) { this.lead = { ...found, month: clock.month, seed: forecast.seed, ahead: found.from - clock.gameHours }; this.onOffer(this.lead); }
    }
    // Eased in and out, so the clouds part and close rather than switch.
    const on = this.heldTo && this.isAt(pos) ? 1 : 0;
    this.level += Math.max(-dt / 8, Math.min(dt / 4, on - this.level));
  }
}
