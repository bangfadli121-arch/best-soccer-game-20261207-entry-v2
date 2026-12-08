// Keyboard + mouse input. Held keys give a steering direction; one-shot presses
// (kick, start, pause, restart) are queued as flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const KICK = new Set(['Space']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);

export function createInput(target, onAim) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let sprint = false;
  let kickQueued = false;
  let actions = 0;
  let aimActive = false;
  let aimX = 0;
  let aimY = 0;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') sprint = true;
    else if (KICK.has(event.code)) {
      if (!event.repeat) kickQueued = true;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') sprint = false;
  });
  window.addEventListener('blur', () => {
    up = false; down = false; left = false; right = false; sprint = false;
  });
  // Mouse aim: the pointer's pitch position steers shots and passes. A click kicks.
  target.addEventListener('pointermove', (event) => {
    const aim = onAim(event.clientX, event.clientY);
    if (aim) {
      aimActive = true;
      aimX = aim.x;
      aimY = aim.y;
    }
  });
  target.addEventListener('pointerdown', (event) => {
    const aim = onAim(event.clientX, event.clientY);
    if (aim) {
      aimActive = true;
      aimX = aim.x;
      aimY = aim.y;
      kickQueued = true;
    } else {
      actions |= ACTION_CONFIRM;
    }
  });

  return {
    // Movement direction in sim space: +x is toward the right goal, +y is up-field.
    move() {
      const mx = (right ? 1 : 0) - (left ? 1 : 0);
      const my = (up ? 1 : 0) - (down ? 1 : 0);
      return { mx, my, sprint };
    },
    takeKick() {
      const k = kickQueued;
      kickQueued = false;
      return k;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    aim() {
      return { active: aimActive, x: aimX, y: aimY };
    },
  };
}
