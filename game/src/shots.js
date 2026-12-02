// The screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh world, the player car driven by the same autopilot
// as the AI rivals, so every frame is what a short race really looks like and
// the same seed always gives the same frame.
import { STEP } from './config.js';
import { EVENT_FINISH } from './world.js';
import { SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

// The title shot idles on the grid for a few seconds so the camera settles.
const START_SECONDS = 6;
// The play shot: a lap and a half in, mid-pack, cars close.
const PLAY_SECONDS = 42;
// The end shot runs the whole race out; the autopilot is quick enough that
// three laps fit well inside the cap.
const END_LIMIT_SECONDS = 420;

function driveRace(world, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.state.phase === 'title') world.startRace();
    if (world.state.phase === 'countdown') {
      world.state.countdownMs = 0;
      world.step(STEP, { steer: 0, throttle: 0, brake: 0, handbrake: 0 });
      continue;
    }
    if (world.state.phase !== 'race') break;
    const me = world.player();
    const events = world.step(STEP, world.autopilot(me, 0.93));
    if (events & EVENT_FINISH) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) {
      world.step(STEP, { steer: 0, throttle: 0, brake: 0, handbrake: 0 });
    }
    return { screen: SCREEN_TITLE };
  }
  if (name === 'play') {
    driveRace(world, PLAY_SECONDS);
    return { screen: world.state.phase === 'finished' ? SCREEN_OVER : SCREEN_PLAY };
  }
  driveRace(world, END_LIMIT_SECONDS);
  return { screen: world.state.phase === 'finished' ? SCREEN_OVER : SCREEN_PLAY };
}
