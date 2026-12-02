// Ember Circuit: the race itself. Pure state and fixed-step simulation — no DOM,
// so the same code runs in the browser and in Node tests. Screens (title,
// countdown, race, results) live here as phase; drawing lives in render.js.
import {
  CAR, COUNTDOWN_MS, DRIVERS, LAPS, STEP,
} from './config.js';
import { buildCentreline, checkpointCount, checkpointOf, crossedLine, HALF_WIDTH, locate, pointAhead } from './track.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_BUMP = 4;
export const EVENT_GO = 8;

const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

export function formatMs(ms) {
  if (ms === null || ms === undefined) return '--:--.---';
  const total = Math.max(0, Math.round(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const rem = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(rem).padStart(3, '0')}`;
}

function makeCar(driver, index, samples, n) {
  const row = Math.floor(index / 2);
  const side = index % 2 === 0 ? -1 : 1;
  const seg = (n - 26 - row * 7 + samples.length) % samples.length;
  const s = samples[seg];
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  const lat = side * 26;
  return {
    driver,
    x: s.x + nx * lat,
    y: s.y + ny * lat,
    angle: s.angle,
    vx: 0,
    vy: 0,
    seg,
    // Unwrapped distance along the track, in samples: negative while the car
    // still sits behind the start line, growing past it without a jump when
    // the sample index wraps. Positions rank on this, never the raw index.
    dist: seg - samples.length,
    lap: 0,
    nextCp: 0,
    seenLast: false,
    progress: seg,
    finished: false,
    finishMs: null,
    lapStartMs: 0,
    lapTimes: [],
    bestLapMs: null,
    offTrack: false,
    drifting: false,
    skidding: false,
    wrongWay: false,
    wrongWayTime: 0,
    bumped: false,
  };
}

export function createWorld(random) {
  const samples = buildCentreline();
  const n = samples.length;
  const cpCount = checkpointCount(samples);
  const lastCp = cpCount - 1;

  const state = {
    samples,
    phase: 'title',
    countdownMs: COUNTDOWN_MS,
    raceMs: 0,
    cars: [],
    fx: [],
    message: null,
    messageUntil: 0,
    shake: 0,
    results: null,
    seed: 0,
  };

  function showMessage(text, ms) {
    state.message = text;
    state.messageUntil = state.raceMs + ms;
  }

  function reset(seed) {
    state.seed = seed;
    state.phase = 'title';
    state.countdownMs = COUNTDOWN_MS;
    state.raceMs = 0;
    state.fx = [];
    state.message = null;
    state.messageUntil = 0;
    state.shake = 0;
    state.results = null;
    // Grid order shuffles with the seed; the player always starts last, so
    // every race is a fight through the field.
    const order = DRIVERS.map((d, i) => i);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const playerFirst = order.indexOf(0);
    [order[0], order[playerFirst]] = [order[playerFirst], order[0]];
    order.reverse();
    state.cars = order.map((driverIndex, grid) => makeCar(DRIVERS[driverIndex], grid, samples, n));
  }

  function player() {
    return state.cars.find((c) => c.driver.isPlayer);
  }

  function raceProgress(car) {
    return car.dist;
  }

  function positions() {
    return [...state.cars].sort((a, b) => raceProgress(b) - raceProgress(a));
  }

  /** The AI's steering/throttle for one car: chase a point up the racing line. */
  function autopilot(car, paceScale) {
    const speed = Math.hypot(car.vx, car.vy);
    // How hard the track bends over the next stretch: brake for it early,
    // and take the inside line through a sharp corner.
    let signedTurn = 0;
    for (let k = 6; k <= 40; k += 2) {
      const t = samples[(car.seg + k) % n].turn;
      if (Math.abs(t) > Math.abs(signedTurn)) signedTurn = t;
    }
    const sharp = Math.abs(signedTurn);
    const targetSpeed = sharp > 0.55 ? 200 : sharp > 0.35 ? 320 : CAR.maxSpeed * car.driver.pace * paceScale;
    const look = Math.round(9 + speed * 0.055);
    const loc = locate(samples, car.x, car.y, car.seg);
    let aimX;
    let aimY;
    if (loc.dist > HALF_WIDTH - 20) {
      // Running wide or off the asphalt: aim at the centreline just ahead
      // until the car is back on it.
      const centre = pointAhead(samples, car.seg, 8, 0);
      aimX = centre.x;
      aimY = centre.y;
    } else {
      // Inside line through a sharp corner, own offset everywhere else.
      const lateral = sharp > 0.35
        ? Math.max(-44, Math.min(44, car.driver.offset * 0.5 + Math.sign(signedTurn) * 40))
        : car.driver.offset;
      const target = pointAhead(samples, car.seg, look, lateral);
      aimX = target.x;
      aimY = target.y;
    }
    const want = Math.atan2(aimY - car.y, aimX - car.x);
    const steer = clamp(angleDiff(want, car.angle) * 2.4, -1, 1);
    let throttle = 1;
    let brake = 0;
    if (speed > targetSpeed + 20) {
      throttle = 0;
      brake = 1;
    } else if (speed > targetSpeed) {
      throttle = 0;
    }
    return { steer, throttle, brake, handbrake: 0 };
  }

  function stepCar(car, input, dt) {
    const speed = Math.hypot(car.vx, car.vy);
    const fwdSpeed = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
    // Steering bites harder the faster the car goes, then eases off near top
    // speed so the car stays drivable — with enough bite at a standstill that
    // a car beached nose-first on a wall can still turn itself free.
    const authority = Math.max(0.3, clamp(Math.abs(fwdSpeed) / 130, 0, 1)) * (1 - clamp(Math.abs(fwdSpeed) / CAR.maxSpeed, 0, 1) * 0.45);
    const dir = fwdSpeed < -5 ? -1 : 1;
    car.angle += input.steer * CAR.steerRate * authority * dir * dt;

    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const lx = -fy;
    const ly = fx;
    let fSpeed = car.vx * fx + car.vy * fy;
    let lSpeed = car.vx * lx + car.vy * ly;

    const loc = locate(samples, car.x, car.y, car.seg);
    car.seg = loc.index;
    car.offTrack = loc.dist > HALF_WIDTH - 6;
    const top = car.offTrack ? CAR.grassMaxSpeed : CAR.maxSpeed;

    if (input.throttle && fSpeed < top) fSpeed += CAR.accel * dt;
    if (input.brake) {
      if (fSpeed > 40) fSpeed -= CAR.brake * dt;
      else fSpeed = Math.max(fSpeed - CAR.reverseAccel * dt, -CAR.maxReverse);
    }
    fSpeed -= fSpeed * CAR.drag * dt;
    if (car.offTrack) fSpeed -= fSpeed * CAR.grassDrag * dt;

    const grip = input.handbrake ? CAR.driftGrip : car.offTrack ? CAR.grassGrip : CAR.grip;
    lSpeed *= Math.exp(-grip * dt);
    car.drifting = input.handbrake === 1 && speed > 220 && Math.abs(lSpeed) > 60;
    car.skidding = (Math.abs(lSpeed) > 150 && speed > 300) || car.drifting;

    car.vx = fx * fSpeed + lx * lSpeed;
    car.vy = fy * fSpeed + ly * lSpeed;
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // The wall: push the car back inside, bleed speed, report the bump.
    const after = locate(samples, car.x, car.y, car.seg);
    car.seg = after.index;
    if (after.dist > HALF_WIDTH + 8) {
      const s = samples[after.index];
      const dx = car.x - s.x;
      const dy = car.y - s.y;
      const d = Math.max(after.dist, 0.001);
      const nx = dx / d;
      const ny = dy / d;
      car.x = s.x + nx * (HALF_WIDTH + 8);
      car.y = s.y + ny * (HALF_WIDTH + 8);
      const outward = car.vx * nx + car.vy * ny;
      if (outward > 0) {
        car.vx -= nx * outward * 1.35;
        car.vy -= ny * outward * 1.35;
      }
      car.vx *= 0.82;
      car.vy *= 0.82;
      car.bumped = true;
    } else {
      car.bumped = false;
    }

    // Skid marks and dust: the visible memory of hard driving.
    if (car.skidding && state.fx.length < 500) {
      state.fx.push({ kind: 'skid', x: car.x - fx * 12, y: car.y - fy * 12, angle: car.angle, ttl: 5 });
    }
    if (car.offTrack && speed > 180 && state.fx.length < 500 && Math.random() < 0.5) {
      state.fx.push({ kind: 'dust', x: car.x, y: car.y, vx: -car.vx * 0.1, vy: -car.vy * 0.1, ttl: 0.7, size: 5 + Math.random() * 7 });
    }
  }

  function updateLap(car, prevSeg) {
    const cp = checkpointOf(car.seg);
    if (cp === car.nextCp) {
      if (cp === lastCp) car.seenLast = true;
      car.nextCp = (car.nextCp + 1) % cpCount;
    }
    if (crossedLine(samples, prevSeg, car.seg) && car.seenLast) {
      car.seenLast = false;
      car.lap += 1;
      const lapMs = state.raceMs - car.lapStartMs;
      car.lapStartMs = state.raceMs;
      car.lapTimes.push(lapMs);
      if (car.bestLapMs === null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      if (car.lap >= LAPS && !car.finished) {
        car.finished = true;
        car.finishMs = state.raceMs;
      }
      return true;
    }
    return false;
  }

  function step(dt, input) {
    let events = 0;
    if (state.phase === 'countdown') {
      state.countdownMs -= dt * 1000;
      if (state.countdownMs <= 0) {
        state.phase = 'race';
        state.raceMs = 0;
        for (const car of state.cars) car.lapStartMs = 0;
        events |= EVENT_GO;
      }
      return events;
    }
    if (state.phase !== 'race') return events;

    state.raceMs += dt * 1000;
    const me = player();

    for (const car of state.cars) {
      const prevSeg = car.seg;
      let cmd;
      if (car.driver.isPlayer) {
        cmd = input;
      } else {
        // Gentle rubber-banding keeps the pack together without feeling rigged.
        const gap = raceProgress(me) - raceProgress(car);
        const paceScale = gap > 500 ? 1.05 : gap < -500 ? 0.96 : 1;
        cmd = autopilot(car, paceScale);
      }
      stepCar(car, cmd, dt);
      // Unwrap the sample index into travelled distance.
      let dSeg = car.seg - prevSeg;
      if (dSeg > n / 2) dSeg -= n;
      if (dSeg < -n / 2) dSeg += n;
      car.dist += dSeg;
      const lapped = updateLap(car, prevSeg);
      if (lapped && car.driver.isPlayer) {
        events |= EVENT_LAP;
        if (car.lap < LAPS) showMessage(car.lap === LAPS - 1 ? 'FINAL LAP' : `LAP ${car.lap + 1}`, 1800);
      }
      if (car.bumped && car.driver.isPlayer) {
        events |= EVENT_BUMP;
        state.shake = 0.25;
      }
      // Wrong way: moving fast against the track's direction.
      const speed = Math.hypot(car.vx, car.vy);
      const s = samples[car.seg];
      const along = car.vx * Math.cos(s.angle) + car.vy * Math.sin(s.angle);
      if (speed > 90 && along < -40) {
        car.wrongWayTime += dt;
        car.wrongWay = car.wrongWayTime > 0.8;
      } else {
        car.wrongWayTime = 0;
        car.wrongWay = false;
      }
      if (car.wrongWay && car.driver.isPlayer) showMessage('WRONG WAY!', 1200);
    }

    // Car-to-car contact: push overlapping cars apart.
    for (let i = 0; i < state.cars.length; i += 1) {
      for (let j = i + 1; j < state.cars.length; j += 1) {
        const a = state.cars[i];
        const b = state.cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = 30;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          a.vx *= 0.985;
          a.vy *= 0.985;
          b.vx *= 0.985;
          b.vy *= 0.985;
          if (a.driver.isPlayer || b.driver.isPlayer) state.shake = Math.max(state.shake, 0.12);
        }
      }
    }

    // Fade the effects; keep the newest.
    for (let i = state.fx.length - 1; i >= 0; i -= 1) {
      const f = state.fx[i];
      f.ttl -= dt;
      if (f.kind === 'dust') {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.size += 14 * dt;
      }
      if (f.ttl <= 0) state.fx.splice(i, 1);
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt);
    if (state.message && state.raceMs > state.messageUntil) state.message = null;

    if (me.finished && state.phase === 'race') {
      state.phase = 'finished';
      events |= EVENT_FINISH;
      const finalOrder = positions();
      state.results = {
        position: finalOrder.indexOf(me) + 1,
        totalMs: me.finishMs,
        lapTimes: [...me.lapTimes],
        bestLapMs: me.bestLapMs,
        order: finalOrder.map((c) => ({
          name: c.driver.name,
          colour: c.driver.colour,
          finished: c.finished,
          timeMs: c.finished ? c.finishMs : null,
          laps: c.lap,
        })),
      };
    }
    return events;
  }

  function startCountdown() {
    state.phase = 'countdown';
    state.countdownMs = COUNTDOWN_MS;
    state.raceMs = 0;
  }

  function startRace() {
    startCountdown();
  }

  return {
    state,
    reset,
    step,
    player,
    positions,
    autopilot,
    startRace,
    startCountdown,
    raceProgress,
    checkpointCount: cpCount,
    sampleCount: n,
  };
}
