// Ember Circuit: boot and the one loop. Input is read every frame, the world
// advances in fixed 1/60 s steps, and the renderer paints what is there. The
// game moves between five screens: title, countdown, play, paused and results.
//
// ?seed=N fixes the grid order and scenery. ?shot=start|play|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
import { BEST_KEY, CAR, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BUMP, EVENT_FINISH, EVENT_GO, EVENT_LAP } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  createRenderer, SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE,
} from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
world.reset();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

// Debug hook for play-tests: read-only state, never a cheat.
window.__world = world;

function runShot(name) {
  const scene = stageShot(name, world);
  const best = readBest();
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, best, false, performance.now());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  window.__getScreen = () => screen;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let beeped = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.reset();
    world.startRace();
    screen = SCREEN_COUNTDOWN;
    beeped = 0;
    announce('Lights out in 3, 2, 1.');
  }

  function finishRace() {
    screen = SCREEN_OVER;
    const total = world.state.results.totalMs;
    if (total > 0 && (best === 0 || total < best)) {
      best = total;
      saveBest(best);
    }
    audio.fanfare();
    announce(`Finished ${world.state.results.position} of 4. Race time ${total} milliseconds.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      audio.setMuted(!audio.isMuted());
      announce(audio.isMuted() ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER)) {
      startRace();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startRace();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    const cmd = {
      steer: input.steer(),
      throttle: input.throttle(),
      brake: input.brake(),
      handbrake: input.handbrake(),
    };
    const events = world.step(STEP, cmd);
    if (events & EVENT_GO) {
      screen = SCREEN_PLAY;
      audio.go();
      announce('Go!');
    }
    if (events & EVENT_LAP) audio.lap();
    if (events & EVENT_BUMP) audio.thud();
    if (events & EVENT_FINISH) finishRace();
    // Countdown beeps: one per whole second.
    if (screen === SCREEN_COUNTDOWN) {
      const n = Math.ceil(world.state.countdownMs / 1000);
      if (n < 3 && beeped !== n) {
        beeped = n;
        audio.beep(false);
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const me = world.player();
    const racing = screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN;
    const speedRatio = me ? Math.min(Math.hypot(me.vx, me.vy) / CAR.maxSpeed, 1) : 0;
    audio.drive(speedRatio, Boolean(me && me.skidding), racing);
    renderer.draw(world.state, screen, best, audio.isMuted(), now);
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Circuit. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
