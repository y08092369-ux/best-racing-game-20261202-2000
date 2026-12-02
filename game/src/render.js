// Ember Circuit: everything the eye sees. The static circuit (grass, asphalt,
// curbs, stands, trees) is painted once onto an offscreen canvas; each frame
// draws that, then skid marks, dust, the cars and the HUD.
import { CAR, LAPS, PALETTE, TRACK_WIDTH, VIEW, WORLD } from './config.js';
import { HALF_WIDTH } from './track.js';
import { formatMs } from './world.js';
import { createRandom, intBetween } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let trackCanvas = null;
  let minimap = null;

  function sizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(VIEW.width * dpr);
    canvas.height = Math.round(VIEW.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  sizeCanvas();
  window.addEventListener('resize', sizeCanvas);

  /** Paint the whole circuit once: grass, runoff, asphalt, curbs, scenery. */
  function buildTrack(samples, random) {
    // A margin of grass around the world so the camera never shows the void
    // beyond the circuit's edge.
    const M = 320;
    const c = document.createElement('canvas');
    c.width = WORLD.width + M * 2;
    c.height = WORLD.height + M * 2;
    const g = c.getContext('2d');
    g.translate(M, M);

    // Grass: two-tone mow stripes plus speckles.
    g.fillStyle = PALETTE.grassA;
    g.fillRect(-M, -M, WORLD.width + M * 2, WORLD.height + M * 2);
    g.fillStyle = PALETTE.grassB;
    for (let y = -M; y < WORLD.height + M; y += 120) {
      if (Math.floor(y / 120) % 2 === 0) g.fillRect(-M, y, WORLD.width + M * 2, 60);
    }
    for (let i = 0; i < 2600; i += 1) {
      g.fillStyle = random() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
      g.fillRect(-M + random() * (WORLD.width + M * 2), -M + random() * (WORLD.height + M * 2), 3 + random() * 8, 3 + random() * 8);
    }
    // A dry runoff apron around the asphalt.
    const path = () => {
      g.beginPath();
      g.moveTo(samples[0].x, samples[0].y);
      for (let i = 1; i < samples.length; i += 1) g.lineTo(samples[i].x, samples[i].y);
      g.closePath();
    };
    path();
    g.strokeStyle = PALETTE.sand;
    g.lineWidth = TRACK_WIDTH + 46;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.stroke();
    // Asphalt.
    path();
    g.strokeStyle = PALETTE.asphalt;
    g.lineWidth = TRACK_WIDTH;
    g.stroke();
    // Edge lines.
    path();
    g.strokeStyle = 'rgba(232,228,216,0.85)';
    g.lineWidth = 3;
    g.setLineDash([]);
    g.stroke();
    // Centre dashes.
    path();
    g.strokeStyle = 'rgba(240,238,230,0.55)';
    g.lineWidth = 4;
    g.setLineDash([26, 34]);
    g.stroke();
    g.setLineDash([]);

    // Corner curbs: red/white blocks along both edges where the track turns.
    for (let i = 0; i < samples.length; i += 6) {
      const s = samples[i];
      if (Math.abs(s.turn) < 0.28) continue;
      const nx = -Math.sin(s.angle);
      const ny = Math.cos(s.angle);
      const red = Math.floor(i / 6) % 2 === 0;
      g.fillStyle = red ? PALETTE.curbRed : PALETTE.curbWhite;
      for (const side of [-1, 1]) {
        const ex = s.x + nx * side * (HALF_WIDTH - 4);
        const ey = s.y + ny * side * (HALF_WIDTH - 4);
        g.save();
        g.translate(ex, ey);
        g.rotate(s.angle);
        g.fillRect(-7, -7, 14, 14);
        g.restore();
      }
    }

    // Start / finish line: a checkered band across the asphalt at sample 0.
    const s0 = samples[0];
    const nx0 = -Math.sin(s0.angle);
    const ny0 = Math.cos(s0.angle);
    g.save();
    g.translate(s0.x, s0.y);
    g.rotate(s0.angle);
    for (let row = -1; row <= 1; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        g.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#f5f5f5';
        g.fillRect(row * 8 - 12, -HALF_WIDTH + col * (TRACK_WIDTH / 8), 8, TRACK_WIDTH / 8);
      }
    }
    g.restore();

    // Scenery: trees, tyre stacks and a grandstand, kept clear of the asphalt.
    const clearOfTrack = (x, y, margin) => {
      for (let i = 0; i < samples.length; i += 4) {
        const dx = x - samples[i].x;
        const dy = y - samples[i].y;
        if (dx * dx + dy * dy < margin * margin) return false;
      }
      return true;
    };
    for (let i = 0; i < 90; i += 1) {
      const x = 60 + random() * (WORLD.width - 120);
      const y = 60 + random() * (WORLD.height - 120);
      if (!clearOfTrack(x, y, HALF_WIDTH + 55)) continue;
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.beginPath();
      g.ellipse(x + 8, y + 10, 26, 14, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = random() < 0.5 ? '#2f6b2a' : '#3a7d33';
      g.beginPath();
      g.arc(x, y, 20 + random() * 10, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#5d9c4a';
      g.beginPath();
      g.arc(x - 6, y - 6, 11, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 26; i += 1) {
      const x = 80 + random() * (WORLD.width - 160);
      const y = 80 + random() * (WORLD.height - 160);
      if (!clearOfTrack(x, y, HALF_WIDTH + 26)) continue;
      for (let t = 0; t < 3; t += 1) {
        g.fillStyle = t % 2 === 0 ? '#22252b' : '#e8e4d8';
        g.beginPath();
        g.arc(x + (t - 1) * 13, y, 10, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#3a3f47';
        g.beginPath();
        g.arc(x + (t - 1) * 13, y, 4, 0, Math.PI * 2);
        g.fill();
      }
    }
    // Grandstand along the start straight.
    const gs = samples[6];
    g.save();
    g.translate(gs.x - Math.sin(gs.angle) * (HALF_WIDTH + 120), gs.y + Math.cos(gs.angle) * (HALF_WIDTH + 120));
    g.rotate(gs.angle);
    g.fillStyle = '#7a4a2b';
    g.fillRect(-190, -34, 380, 68);
    g.fillStyle = '#e8e4d8';
    for (let r = 0; r < 4; r += 1) g.fillRect(-180, -28 + r * 16, 360, 10);
    g.fillStyle = '#ff6b35';
    g.fillRect(-190, -44, 380, 12);
    g.fillStyle = '#fff';
    g.font = 'bold 20px sans-serif';
    g.textAlign = 'center';
    g.fillText('EMBER CIRCUIT', 0, -50);
    g.restore();

    // Billboards around the outside.
    const boards = ['EMBER GP', 'TURBO', 'APEX', 'DRIFT'];
    boards.forEach((text, i) => {
      const s = samples[Math.floor(((i + 1) * samples.length) / 5)];
      const bx = s.x - Math.sin(s.angle) * (HALF_WIDTH + 90);
      const by = s.y + Math.cos(s.angle) * (HALF_WIDTH + 90);
      g.save();
      g.translate(bx, by);
      g.rotate(s.angle + Math.PI / 2);
      g.fillStyle = ['#d8402e', '#1c6fc4', '#c79a12', '#6a32c4'][i];
      g.fillRect(-64, -20, 128, 40);
      g.fillStyle = '#fff';
      g.font = 'bold 22px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, 0, 1);
      g.restore();
    });

    minimap = samples.map((s) => ({ x: s.x, y: s.y }));
    c.__margin = M;
    return c;
  }

  function drawCar(car, isPlayer) {
    const speed = Math.hypot(car.vx, car.vy);
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Wheels.
    ctx.fillStyle = '#14161a';
    ctx.fillRect(-13, -CAR.width / 2 - 2, 9, 5);
    ctx.fillRect(5, -CAR.width / 2 - 2, 9, 5);
    ctx.fillRect(-13, CAR.width / 2 - 3, 9, 5);
    ctx.fillRect(5, CAR.width / 2 - 3, 9, 5);
    // Body.
    ctx.fillStyle = car.driver.dark;
    roundRect(ctx, -CAR.length / 2 - 1, -CAR.width / 2 - 1, CAR.length + 2, CAR.width + 2, 6);
    ctx.fill();
    ctx.fillStyle = car.driver.colour;
    roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 6);
    ctx.fill();
    // Nose stripe and cockpit.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(2, -3, CAR.length / 2 - 2, 6);
    ctx.fillStyle = '#20242c';
    roundRect(ctx, -6, -6, 12, 12, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(180,220,255,0.7)';
    roundRect(ctx, -4, -5, 8, 10, 3);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = car.driver.dark;
    ctx.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 2, 4, CAR.width + 4);
    ctx.restore();
    if (isPlayer) {
      // A small marker so the eye always finds your car in the pack.
      ctx.save();
      ctx.translate(car.x, car.y - 30 - Math.sin(performance.now() / 300) * 2);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(-7, -4);
      ctx.lineTo(7, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    return speed;
  }

  function drawHud(state, screen, best, muted) {
    const me = state.cars.find((c) => c.driver.isPlayer);
    const speed = me ? Math.hypot(me.vx, me.vy) : 0;
    const kmh = Math.round(speed * 0.36);
    const order = [...state.cars].sort((a, b) => b.dist - a.dist);
    const rank = order.indexOf(me) + 1;
    const lap = me ? Math.min(me.lap + 1, LAPS) : 1;

    ctx.textBaseline = 'alphabetic';
    // Top-left: lap, position, race time.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(10,12,16,0.55)';
    roundRect(ctx, 16, 14, 218, 96, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`LAP ${lap}/${LAPS}`, 30, 52);
    ctx.font = 'bold 22px sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(`P${rank} / ${state.cars.length}`, 30, 84);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '20px sans-serif';
    ctx.fillText(formatMs(state.raceMs), 128, 84);

    // Top-right: speed.
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(10,12,16,0.55)';
    roundRect(ctx, VIEW.width - 234, 14, 218, 96, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText(String(kmh), VIEW.width - 76, 62);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('km/h', VIEW.width - 30, 62);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(VIEW.width - 204, 78, 174, 8);
    ctx.fillStyle = me && me.offTrack ? '#ffb02e' : '#ff6b35';
    ctx.fillRect(VIEW.width - 204, 78, 174 * Math.min(speed / CAR.maxSpeed, 1), 8);
    if (me && me.offTrack) {
      ctx.fillStyle = '#ffb02e';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('OFF TRACK — SLOW', VIEW.width - 30, 102);
    }

    // Bottom-left: lap times.
    if (me && (me.lapTimes.length > 0 || state.raceMs > 0)) {
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(10,12,16,0.55)';
      roundRect(ctx, 16, VIEW.height - 84, 250, 68, 10);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '17px sans-serif';
      const last = me.lapTimes[me.lapTimes.length - 1];
      ctx.fillText(`LAST  ${last !== undefined ? formatMs(last) : '--:--.---'}`, 30, VIEW.height - 54);
      ctx.fillText(`BEST  ${formatMs(me.bestLapMs)}`, 30, VIEW.height - 28);
    }

    // Bottom-right: minimap with live dots.
    const mw = 220;
    const mh = 132;
    const mx = VIEW.width - mw - 16;
    const my = VIEW.height - mh - 16;
    ctx.fillStyle = 'rgba(10,12,16,0.55)';
    roundRect(ctx, mx - 8, my - 8, mw + 16, mh + 16, 10);
    ctx.fill();
    if (minimap) {
      const sx = mw / WORLD.width;
      const sy = mh / WORLD.height;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      minimap.forEach((p, i) => {
        const px = mx + p.x * sx;
        const py = my + p.y * sy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.stroke();
      for (const car of state.cars) {
        ctx.fillStyle = car.driver.colour;
        ctx.beginPath();
        ctx.arc(mx + car.x * sx, my + car.y * sy, car.driver.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fill();
        if (car.driver.isPlayer) {
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }

    // Centre messages.
    if (state.message) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 44px sans-serif';
      ctx.fillStyle = 'rgba(10,12,16,0.6)';
      const w = ctx.measureText(state.message).width + 48;
      roundRect(ctx, VIEW.width / 2 - w / 2, 128, w, 62, 12);
      ctx.fill();
      ctx.fillStyle = state.message === 'WRONG WAY!' ? '#ff5252' : '#ffd23f';
      ctx.fillText(state.message, VIEW.width / 2, 172);
    }

    // Controls hint, early in the race.
    if (screen === SCREEN_PLAY && state.raceMs < 9000) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.font = '16px sans-serif';
      ctx.fillText('↑ accelerate · ↓ brake / reverse · ← → steer · SPACE handbrake · P pause · M mute', VIEW.width / 2, VIEW.height - 18);
    }
    if (muted) {
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = '15px sans-serif';
      ctx.fillText('🔇 muted (M)', 16, VIEW.height - 100);
    }
  }

  function drawTitle(state, best) {
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    grad.addColorStop(0, 'rgba(20,10,30,0.25)');
    grad.addColorStop(0.55, 'rgba(20,10,30,0.45)');
    grad.addColorStop(1, 'rgba(20,10,30,0.78)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('— SUNSET GRAND PRIX —', VIEW.width / 2, 128);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 92px sans-serif';
    ctx.fillText('EMBER CIRCUIT', VIEW.width / 2, 224);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '24px sans-serif';
    ctx.fillText('Three laps. Four cars. One sunset. Beat them all to the line.', VIEW.width / 2, 268);

    ctx.fillStyle = 'rgba(10,12,16,0.6)';
    roundRect(ctx, VIEW.width / 2 - 300, 310, 600, 150, 14);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '20px sans-serif';
    ctx.fillText('↑ / W  accelerate        ↓ / S  brake & reverse', VIEW.width / 2, 348);
    ctx.fillText('← → / A D  steer        SPACE  handbrake drift', VIEW.width / 2, 382);
    ctx.fillText('P  pause        M  mute        R  restart', VIEW.width / 2, 416);
    ctx.fillText('Finish all 3 laps — every checkpoint counts, no shortcuts.', VIEW.width / 2, 444);

    ctx.fillStyle = '#ff6b35';
    roundRect(ctx, VIEW.width / 2 - 190, 492, 380, 62, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('PRESS ENTER OR CLICK TO RACE', VIEW.width / 2, 532);

    if (best) {
      ctx.fillStyle = '#ffd23f';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(`Your best race: ${formatMs(best)}`, VIEW.width / 2, 592);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '16px sans-serif';
    ctx.fillText('NOVA · JUNO · ORIN are waiting on the grid.', VIEW.width / 2, 628);
  }

  function drawCountdown(state) {
    const n = Math.ceil(state.countdownMs / 1000);
    ctx.textAlign = 'center';
    const label = n > 0 ? String(n) : 'GO!';
    ctx.font = 'bold 150px sans-serif';
    ctx.fillStyle = n > 0 ? '#ffffff' : '#7CFC66';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 24;
    ctx.fillText(label, VIEW.width / 2, VIEW.height / 2 + 50);
    ctx.shadowBlur = 0;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('Lights out in…', VIEW.width / 2, VIEW.height / 2 - 110);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(10,12,16,0.65)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2);
    ctx.font = '22px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('P or Enter to resume · R to restart', VIEW.width / 2, VIEW.height / 2 + 48);
  }

  function drawOver(state, best) {
    const r = state.results;
    ctx.fillStyle = 'rgba(10,12,16,0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    const ordinal = ['1st', '2nd', '3rd', '4th'][r.position - 1];
    ctx.fillStyle = r.position === 1 ? '#ffd23f' : '#ffffff';
    ctx.font = 'bold 72px sans-serif';
    ctx.fillText(r.position === 1 ? '🏆 YOU WIN!' : `${ordinal.toUpperCase()} PLACE`, VIEW.width / 2, 150);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '26px sans-serif';
    ctx.fillText(`Race time  ${formatMs(r.totalMs)}      Best lap  ${formatMs(r.bestLapMs)}`, VIEW.width / 2, 200);

    // Results table.
    const x0 = VIEW.width / 2 - 330;
    const winnerTime = r.order[0].finished ? r.order[0].timeMs : r.totalMs;
    ctx.textAlign = 'left';
    ctx.font = '22px sans-serif';
    r.order.forEach((row, i) => {
      const y = 258 + i * 46;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)';
      roundRect(ctx, x0, y - 30, 660, 40, 8);
      ctx.fill();
      ctx.fillStyle = row.colour;
      ctx.beginPath();
      ctx.arc(x0 + 26, y - 10, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${i + 1}.  ${row.name}`, x0 + 48, y - 2);
      ctx.textAlign = 'right';
      if (row.finished) {
        ctx.fillText(i === 0 ? formatMs(row.timeMs) : `+${formatMs(row.timeMs - winnerTime)}`, x0 + 640, y - 2);
      } else {
        ctx.fillText(`Lap ${Math.min(row.laps + 1, LAPS)}/${LAPS}`, x0 + 640, y - 2);
      }
      ctx.textAlign = 'left';
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '20px sans-serif';
    r.lapTimes.forEach((t, i) => {
      ctx.fillText(`Lap ${i + 1}: ${formatMs(t)}`, VIEW.width / 2, 470 + i * 28);
    });
    if (best) {
      ctx.fillStyle = '#ffd23f';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(`Your best race: ${formatMs(best)}`, VIEW.width / 2, 470 + r.lapTimes.length * 28 + 12);
    }
    ctx.fillStyle = '#ff6b35';
    roundRect(ctx, VIEW.width / 2 - 210, 596, 420, 54, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('PRESS R OR ENTER TO RACE AGAIN', VIEW.width / 2, 631);
  }

  function draw(state, screen, best, muted, timeMs) {
    const me = state.cars.find((c) => c.driver.isPlayer);
    if (!trackCanvas) trackCanvas = buildTrack(state.samples, createRandom(20261202));
    // Camera: follow the player with a little lookahead; title drifts slowly.
    let cx = VIEW.width / 2;
    let cy = VIEW.height / 2;
    let zoom = 1;
    if (screen === SCREEN_TITLE) {
      const t = timeMs / 1000;
      const s = state.samples[0];
      cx = s.x + Math.sin(t * 0.12) * 260;
      cy = s.y + Math.cos(t * 0.09) * 130;
      zoom = 0.62;
    } else if (me) {
      const speed = Math.hypot(me.vx, me.vy);
      cx = me.x + me.vx * 0.22;
      cy = me.y + me.vy * 0.22;
      zoom = speed > 420 ? 0.86 : 0.95;
    }
    if (state.shake > 0) {
      cx += (Math.random() - 0.5) * state.shake * 30;
      cy += (Math.random() - 0.5) * state.shake * 30;
    }
    ctx.fillStyle = PALETTE.grassA;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.save();
    ctx.translate(VIEW.width / 2, VIEW.height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-cx, -cy);
    ctx.drawImage(trackCanvas, -trackCanvas.__margin, -trackCanvas.__margin);
    // Skid marks and dust, oldest first.
    for (const f of state.fx) {
      if (f.kind === 'skid') {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        ctx.fillStyle = `rgba(15,15,18,${Math.min(0.5, f.ttl / 5)})`;
        ctx.fillRect(-8, -2.5, 16, 5);
        ctx.restore();
      } else {
        ctx.fillStyle = `rgba(210,190,150,${Math.min(0.35, f.ttl * 0.5)})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Rivals first, player on top.
    for (const car of state.cars) {
      if (!car.driver.isPlayer) drawCar(car, false);
    }
    if (me) drawCar(me, true);
    ctx.restore();

    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_COUNTDOWN) {
      drawHud(state, screen, best, muted);
      drawCountdown(state);
    } else if (screen === SCREEN_PAUSED) {
      drawHud(state, screen, best, muted);
      drawPaused();
    } else if (screen === SCREEN_OVER) {
      drawHud(state, screen, best, muted);
      drawOver(state, best);
    } else {
      drawHud(state, screen, best, muted);
    }
  }

  return { draw, sizeCanvas };
}
