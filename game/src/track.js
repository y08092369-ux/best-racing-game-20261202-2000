// The circuit: a closed Catmull-Rom spline through TRACK_POINTS, sampled into a
// centreline, with helpers that answer "where on the track is this point?" and
// "where is the racing line ahead?". Pure geometry, no DOM, so Node can test it.
import { CHECKPOINT_EVERY, SAMPLE_SPACING, TRACK_POINTS, TRACK_WIDTH } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Sample the closed loop into evenly spaced centreline points with headings. */
export function buildCentreline() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_SPACING));
    for (let s = 0; s < steps; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  // Resample to a steady spacing so distances along the line stay honest.
  const spaced = [raw[0]];
  let acc = 0;
  for (let i = 1; i <= raw.length; i += 1) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    acc += d;
    if (acc >= SAMPLE_SPACING) {
      spaced.push(b);
      acc = 0;
    }
  }
  const samples = spaced.map((p, i) => {
    const q = spaced[(i + 1) % spaced.length];
    return { x: p[0], y: p[1], angle: Math.atan2(q[1] - p[1], q[0] - p[0]) };
  });
  // Curvature ahead: how much the heading turns over the next stretch, used by
  // the AI to brake for corners and by the renderer to paint corner curbs.
  const look = 14;
  for (let i = 0; i < samples.length; i += 1) {
    let turn = samples[(i + look) % samples.length].angle - samples[i].angle;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    samples[i].turn = turn;
  }
  return samples;
}

export const HALF_WIDTH = TRACK_WIDTH / 2;

/**
 * Where `x, y` sits against the centreline, searching a window around
 * `hint` (the car's last known sample) so a nearby parallel stretch of track
 * can never steal it. Returns { index, dist, along } where along is the
 * signed distance past the sample along the heading.
 */
export function locate(samples, x, y, hint) {
  const n = samples.length;
  const window = 28;
  let best = -1;
  let bestD = Infinity;
  let bestAlong = 0;
  for (let k = -window; k <= window; k += 1) {
    const i = (((hint + k) % n) + n) % n;
    const s = samples[i];
    const dx = x - s.x;
    const dy = y - s.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
      bestAlong = dx * Math.cos(s.angle) + dy * Math.sin(s.angle);
    }
  }
  return { index: best, dist: Math.sqrt(bestD), along: bestAlong };
}

/** True when the car has crossed the start line heading the right way. */
export function crossedLine(samples, prev, next) {
  const n = samples.length;
  return prev > n - 40 && next < 40;
}

/** Checkpoint index (0..count-1) for a centreline sample. */
export function checkpointOf(index) {
  return Math.floor(index / CHECKPOINT_EVERY);
}

export function checkpointCount(samples) {
  return Math.ceil(samples.length / CHECKPOINT_EVERY);
}

/** Centreline sample `ahead` samples past `index`, with a lateral offset. */
export function pointAhead(samples, index, ahead, lateral) {
  const s = samples[((index + ahead) % samples.length + samples.length) % samples.length];
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return { x: s.x + nx * lateral, y: s.y + ny * lateral, angle: s.angle, turn: s.turn };
}
