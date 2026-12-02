// Keyboard and mouse input: a live key set for steering, plus an ordered queue
// of one-shot actions (confirm, pause, mute, restart) so a key pressed in the
// same frame as a click is never lost.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;

const KEY_ACTIONS = {
  enter: ACTION_CONFIRM,
  ' ': ACTION_CONFIRM,
  p: ACTION_PAUSE,
  escape: ACTION_PAUSE,
  m: ACTION_MUTE,
  r: ACTION_RESTART,
};

export function createInput(canvas) {
  const keys = new Set();
  let queued = 0;

  function onKeyDown(event) {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    keys.add(key);
    const action = KEY_ACTIONS[key];
    if (action !== undefined) {
      queued |= action;
      event.preventDefault();
    }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  }
  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }
  function onPointer(event) {
    queued |= ACTION_CONFIRM;
    event.preventDefault();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointer);

  function down(...names) {
    return names.some((name) => keys.has(name));
  }

  return {
    /** Steering: -1 left, 0 straight, 1 right. */
    steer() {
      const left = down('arrowleft', 'a') ? 1 : 0;
      const right = down('arrowright', 'd') ? 1 : 0;
      return right - left;
    },
    throttle() {
      return down('arrowup', 'w') ? 1 : 0;
    },
    brake() {
      return down('arrowdown', 's') ? 1 : 0;
    },
    handbrake() {
      return down(' ') ? 1 : 0;
    },
    /** One-shot actions since the last call, in the order they happened. */
    takeActions() {
      const actions = queued;
      queued = 0;
      return actions;
    },
  };
}
