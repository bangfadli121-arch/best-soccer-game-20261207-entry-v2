// Deterministic screenshot scenes behind ?shot=kickoff|play|goal|end.
// Each one plays the real rules forward from a fresh sim (or stages a real goal
// through the sim's own stageGoal), so the frame is what a real match looks like
// and the same seed always gives the same frame.
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY } from './sim.js';
import { STEP } from './config.js';

const PLAY_SECONDS = 24;

function runAiOnly(sim, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    sim.step(STEP, { mx: 0, my: 0, sprint: false, kick: false, aimActive: false, aimX: 0, aimY: 0 }, false);
    if (sim.state.phase === PHASE_FULLTIME) break;
  }
}

export function stageShot(name, sim, setCameraMode) {
  if (name === 'kickoff') {
    sim.reset();
    setCameraMode('wide');
    return { screen: 'title', camera: 'wide' };
  }
  if (name === 'play') {
    sim.reset();
    runAiOnly(sim, PLAY_SECONDS);
    setCameraMode('wide');
    return { screen: 'play', camera: 'wide' };
  }
  if (name === 'goal') {
    sim.reset();
    runAiOnly(sim, 9);
    // Stage a real goal through the sim so banner, confetti and celebration fire.
    sim.stageGoal(0);
    setCameraMode('celebration');
    return { screen: 'play', camera: 'celebration' };
  }
  if (name === 'end') {
    sim.reset();
    runAiOnly(sim, 130);
    if (sim.state.phase !== PHASE_FULLTIME) sim.stageFulltime();
    setCameraMode('wide');
    return { screen: 'fulltime', camera: 'wide' };
  }
  return null;
}

export { PHASE_GOAL, PHASE_PLAY };
