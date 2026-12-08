// Night Cup boot and the one loop: input is read every frame, the sim advances in
// fixed 1/60 s steps, and the renderer paints what is there. Screens: title (with
// a live AI attract match behind it), play, paused, full-time.
// ?seed=N fixes the match. ?shot=kickoff|play|goal|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.
import { MATCH_SECONDS, STEP } from './config.js';
import { createSim, PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY } from './sim.js';
import { createRenderer } from './render.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const GOAL_BANNER_MS = 2600;

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot') || params.get('demo');
const shot = shotParam === 'celebration' ? 'goal' : shotParam;
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 42;
const quality = params.get('quality') === 'low' ? 'low' : 'high';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const scoreH = document.getElementById('score-h');
const scoreA = document.getElementById('score-a');
const clockEl = document.getElementById('clock');
const banner = document.getElementById('goal-banner');
const bannerText = document.getElementById('goal-banner-text');
const titleEl = document.getElementById('title-screen');
const fulltimeEl = document.getElementById('fulltime-screen');
const ftScore = document.getElementById('ft-score');
const ftStats = document.getElementById('ft-stats');
const pausedEl = document.getElementById('paused-screen');

const sim = createSim(seed);
const renderer = createRenderer(canvas, quality);

let screen = 'title';
let painted = 0;
let ready = false;
let bannerUntil = 0;
let lastScoreH = -1;
let lastScoreA = -1;
let lastClock = '';

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function syncHud() {
  const st = sim.state;
  if (st.scoreH !== lastScoreH) {
    scoreH.textContent = String(st.scoreH);
    lastScoreH = st.scoreH;
  }
  if (st.scoreA !== lastScoreA) {
    scoreA.textContent = String(st.scoreA);
    lastScoreA = st.scoreA;
  }
  const c = fmtClock(st.timeLeft);
  if (c !== lastClock) {
    clockEl.textContent = c;
    lastClock = c;
  }
}

function announce(message) {
  statusEl.textContent = message;
}

function showTitle() {
  screen = 'title';
  titleEl.classList.remove('hidden');
  fulltimeEl.classList.add('hidden');
  pausedEl.classList.add('hidden');
  announce('Night Cup. Rimba FC lawan Garuda FC. Tekan Spasi atau klik untuk mulai.');
}

function startMatch() {
  sim.reset();
  screen = 'play';
  titleEl.classList.add('hidden');
  fulltimeEl.classList.add('hidden');
  pausedEl.classList.add('hidden');
  renderer.setCameraMode('wide');
  announce('Pertandingan dimulai. Rimba FC lawan Garuda FC.');
}

function showFulltime() {
  screen = 'fulltime';
  titleEl.classList.add('hidden');
  pausedEl.classList.add('hidden');
  const st = sim.state;
  const winner = st.scoreH > st.scoreA ? 'RIMBA FC MENANG' : st.scoreA > st.scoreH ? 'GARUDA FC MENANG' : 'IMBANG';
  ftScore.textContent = `${st.scoreH} - ${st.scoreA}`;
  const possTotal = Math.max(1, st.possH + st.possA);
  const possH = Math.round((st.possH / possTotal) * 100);
  ftStats.textContent = `${winner}  •  Tembakan ${st.shotsH} - ${st.shotsA}  •  Penguasaan bola ${possH}% - ${100 - possH}%`;
  fulltimeEl.classList.remove('hidden');
  renderer.setCameraMode('wide');
  announce(`Full time. Rimba ${st.scoreH}, Garuda ${st.scoreA}. ${winner}. Tekan R untuk main lagi.`);
}

function handleGoal(event) {
  const name = event.team === 0 ? 'RIMBA FC' : 'GARUDA FC';
  bannerText.textContent = `GOOOOL! ${name}`;
  banner.classList.remove('hidden');
  bannerUntil = performance.now() + GOAL_BANNER_MS;
  const gx = event.team === 0 ? 42 : -42;
  renderer.burstConfetti(gx, 0);
  renderer.drawScreen(event.scoreH, event.scoreA, `GOOOL ${name}`);
  renderer.setCameraMode('celebration');
  announce(`Gol! ${name}. Skor Rimba ${event.scoreH}, Garuda ${event.scoreA}.`);
}

function handleEvents(events) {
  for (const e of events) {
    if (e.type === 'goal') handleGoal(e);
    else if (e.type === 'kickoff') renderer.setCameraMode('wide');
    else if (e.type === 'fulltime') showFulltime();
  }
}

function resize() {
  renderer.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

const input = createInput(canvas, (x, y) => renderer.screenToPitch(x, y));

function runShot(name) {
  const staged = stageShot(name, sim, (mode) => renderer.setCameraMode(mode));
  if (!staged) {
    startMatch();
    return;
  }
  screen = staged.screen === 'fulltime' ? 'fulltime' : 'play';
  if (staged.screen === 'fulltime') {
    showFulltime();
  } else {
    titleEl.classList.add('hidden');
    fulltimeEl.classList.add('hidden');
  }
  if (name === 'goal') {
    bannerText.textContent = 'GOOOOL! RIMBA FC';
    banner.classList.remove('hidden');
    renderer.burstConfetti(42, 0);
    renderer.drawScreen(sim.state.scoreH, sim.state.scoreA, 'GOOOL RIMBA FC');
  } else {
    renderer.drawScreen(sim.state.scoreH, sim.state.scoreA, name === 'end' ? 'FULL-TIME' : 'NIGHT CUP');
  }
  syncHud();
  function paint() {
    renderer.render(sim.getState(), performance.now() / 1000);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      ready = true;
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  showTitle();
  // Attract mode: the AI plays a live match behind the title screen.
  sim.reset();
  let accumulator = 0;
  let last = performance.now();

  function stepSim(kickPressed) {
    const mv = input.move();
    const aim = input.aim();
    const simInput = {
      mx: mv.mx, my: mv.my, sprint: mv.sprint,
      kick: kickPressed, aimActive: aim.active, aimX: aim.x, aimY: aim.y,
    };
    const human = screen === 'play';
    const events = sim.step(STEP, simInput, human);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    const kickPressed = input.takeKick();
    if (kickPressed && (screen === 'title' || screen === 'fulltime')) {
      startMatch();
      accumulator = 0;
    }
    if (actions & ACTION_CONFIRM && (screen === 'title' || screen === 'fulltime')) {
      startMatch();
      accumulator = 0;
    } else if (actions & ACTION_RESTART && screen !== 'title') {
      startMatch();
      accumulator = 0;
    } else if (actions & ACTION_PAUSE && screen === 'play') {
      screen = 'paused';
      pausedEl.classList.remove('hidden');
      announce('Jeda.');
    } else if (actions & ACTION_PAUSE && screen === 'paused') {
      screen = 'play';
      pausedEl.classList.add('hidden');
      announce('Lanjut.');
    }
    if (screen === 'title' || screen === 'play') {
      while (accumulator >= STEP && (screen === 'title' || screen === 'play')) {
        stepSim(kickPressed);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    if (bannerUntil && now > bannerUntil) {
      banner.classList.add('hidden');
      bannerUntil = 0;
      renderer.drawScreen(sim.state.scoreH, sim.state.scoreA, 'NIGHT CUP');
    }
    syncHud();
    renderer.render(sim.getState(), now / 1000);
    painted += 1;
    if (painted === 3) ready = true;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'play') {
      screen = 'paused';
      pausedEl.classList.remove('hidden');
    }
  });

  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

window.__GAME__ = {
  get ready() {
    return ready;
  },
  reset(newSeed) {
    sim.reset(newSeed);
    startMatch();
    return sim.getState();
  },
  step(frames) {
    for (let i = 0; i < frames; i += 1) {
      const events = sim.step(STEP, { mx: 0, my: 0, sprint: false, kick: false, aimActive: false, aimX: 0, aimY: 0 }, false);
      handleEvents(events);
    }
    syncHud();
    renderer.render(sim.getState(), performance.now() / 1000);
    return sim.getState();
  },
  loadScenario(name) {
    const staged = stageShot(name, sim, (mode) => renderer.setCameraMode(mode));
    if (!staged) return null;
    if (name === 'goal') handleGoal({ team: 0, scoreH: sim.state.scoreH, scoreA: sim.state.scoreA });
    if (name === 'end') {
      showFulltime();
      renderer.drawScreen(sim.state.scoreH, sim.state.scoreA, 'FULL-TIME');
    }
    syncHud();
    renderer.render(sim.getState(), performance.now() / 1000);
    return sim.getState();
  },
  getState() {
    return { ...sim.getState(), screen, stats: renderer.stats() };
  },
  get captureReady() {
    return ready && painted >= 2;
  },
};
