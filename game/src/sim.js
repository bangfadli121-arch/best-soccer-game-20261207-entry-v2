// Night Cup simulation: pure 2D rules, no drawing, no browser, no THREE.
// Fixed 1/60 s steps, seeded RNG only. The renderer reads getState() and never
// decides anything. step() returns the events that happened, so the caller can
// react (banner, confetti, crowd) without the sim knowing about screens.
import { AI, BALL, FIELD, FORMATION, GOAL, MATCH_SECONDS, PLAYER, STEP } from './config.js';
import { createRandom } from './random.js';

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';

const KICKOFF_FREEZE = 0.9;
const GOAL_FREEZE = 3.2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

export function createSim(seed) {
  let rng = createRandom(seed);
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let i = 0; i < 5; i += 1) {
      const f = FORMATION[i];
      players.push({
        team,
        role: f.role,
        num: team === 0 ? f.num : [1, 2, 3, 7, 11][i],
        x: 0, y: 0, vx: 0, vy: 0,
        face: team === 0 ? 0 : Math.PI,
        homeX: 0, homeY: 0,
        kickCooldown: 0, stealCooldown: 0,
        stamina: 100, sprinting: false,
        animPhase: rng() * 6.28, kickAnim: 0,
        speedNow: 0,
      });
    }
  }
  const ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: -1 };
  const state = {
    phase: PHASE_KICKOFF,
    phaseT: 0,
    timeLeft: MATCH_SECONDS,
    elapsed: 0,
    scoreH: 0,
    scoreA: 0,
    shotsH: 0,
    shotsA: 0,
    possH: 0,
    possA: 0,
    kickoffTeam: 0,
    goalScorer: -1,
    controlled: 3,
    seed,
  };
  let ownedT = 0;
  let prevOwner = null;

  function placeFormation(kickoffTeam) {
    for (const p of players) {
      const f = FORMATION[players.indexOf(p) % 5];
      const dir = p.team === 0 ? 1 : -1;
      p.homeX = f.x * dir;
      p.homeY = f.y;
      p.x = f.x * dir;
      p.y = f.y;
      p.vx = 0; p.vy = 0;
      p.face = p.team === 0 ? 0 : Math.PI;
      p.kickCooldown = 0; p.stealCooldown = 0;
      p.stamina = 100;
      p.kickAnim = 0;
    }
    // Kicking team's striker takes the ball at the centre spot.
    const kicker = players.find((p) => p.team === kickoffTeam && p.role === 'FW' && p.num === (kickoffTeam === 0 ? 9 : 7));
    kicker.x = kickoffTeam === 0 ? -0.9 : 0.9;
    kicker.y = 0;
    kicker.face = kickoffTeam === 0 ? 0 : Math.PI;
    ball.x = 0; ball.y = 0; ball.z = 0;
    ball.vx = 0; ball.vy = 0; ball.vz = 0;
    ball.owner = kicker;
    ball.lastTouch = kickoffTeam;
    prevOwner = kicker;
    ownedT = 0;
  }

  function reset(newSeed) {
    if (newSeed !== undefined) {
      state.seed = newSeed;
      rng = createRandom(newSeed);
    }
    state.phase = PHASE_KICKOFF;
    state.phaseT = 0;
    state.timeLeft = MATCH_SECONDS;
    state.elapsed = 0;
    state.scoreH = 0;
    state.scoreA = 0;
    state.shotsH = 0;
    state.shotsA = 0;
    state.possH = 0;
    state.possA = 0;
    state.kickoffTeam = 0;
    state.goalScorer = -1;
    placeFormation(0);
    updateControlled();
  }

  function goalX(team) {
    // The goal a team attacks: home attacks +x.
    return team === 0 ? FIELD.halfLength : -FIELD.halfLength;
  }
  function ownGoalX(team) {
    return team === 0 ? -FIELD.halfLength : FIELD.halfLength;
  }
  function teamOf(p) {
    return p.team;
  }
  function opponents(p) {
    return players.filter((q) => q.team !== p.team);
  }
  function teammates(p) {
    return players.filter((q) => q.team === p.team && q !== p);
  }
  function nearestTo(x, y, list) {
    let best = null;
    let bestD = Infinity;
    for (const q of list) {
      const d = dist(x, y, q.x, q.y);
      if (d < bestD) { bestD = d; best = q; }
    }
    return best;
  }

  function updateControlled() {
    // Human controls the ball carrier when home has it, else the home outfielder
    // nearest the ball. Switch only when another is clearly closer, to avoid flicker.
    if (ball.owner && ball.owner.team === 0) {
      state.controlled = players.indexOf(ball.owner);
      return;
    }
    const home = players.filter((p) => p.team === 0 && p.role !== 'GK');
    const near = nearestTo(ball.x, ball.y, home);
    const cur = players[state.controlled];
    if (!cur || cur.team !== 0 || cur.role === 'GK') {
      state.controlled = players.indexOf(near);
      return;
    }
    const dCur = dist(ball.x, ball.y, cur.x, cur.y);
    const dNear = dist(ball.x, ball.y, near.x, near.y);
    if (dNear + 1.5 < dCur) state.controlled = players.indexOf(near);
  }

  function movePlayer(p, tx, ty, maxSpeed, dt) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    let wantX = 0;
    let wantY = 0;
    if (d > 0.05) {
      wantX = (dx / d) * maxSpeed;
      wantY = (dy / d) * maxSpeed;
    }
    p.vx += (wantX - p.vx) * Math.min(1, (PLAYER.accel / Math.max(maxSpeed, 1)) * dt * 3.2);
    p.vy += (wantY - p.vy) * Math.min(1, (PLAYER.accel / Math.max(maxSpeed, 1)) * dt * 3.2);
    const sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    if (sp > maxSpeed) {
      p.vx = (p.vx / sp) * maxSpeed;
      p.vy = (p.vy / sp) * maxSpeed;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.x = clamp(p.x, -FIELD.halfLength - 1.5, FIELD.halfLength + 1.5);
    p.y = clamp(p.y, -FIELD.halfWidth - 1.5, FIELD.halfWidth + 1.5);
    p.speedNow = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    if (p.speedNow > 0.4) {
      p.face = Math.atan2(-p.vy, p.vx);
      p.animPhase += dt * p.speedNow * 1.9;
    }
    if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - dt);
    if (p.kickCooldown > 0) p.kickCooldown -= dt;
    if (p.stealCooldown > 0) p.stealCooldown -= dt;
  }

  function movePlayerDir(p, dx, dy, maxSpeed, dt) {
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.01) {
      movePlayer(p, p.x, p.y, maxSpeed, dt);
      return;
    }
    movePlayer(p, p.x + (dx / len) * 4, p.y + (dy / len) * 4, maxSpeed, dt);
  }

  function kickBall(kicker, tx, ty, speed, lift) {
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const err = (rng() - 0.5) * 0.1;
    const ang = Math.atan2(dy, dx) + err;
    ball.vx = Math.cos(ang) * speed;
    ball.vy = Math.sin(ang) * speed;
    ball.vz = lift;
    ball.owner = null;
    ball.lastTouch = kicker.team;
    kicker.kickCooldown = PLAYER.kickCooldown;
    kicker.kickAnim = 0.45;
  }

  function aiShootOrPass(carrier) {
    const gx = goalX(carrier.team);
    const dGoal = dist(carrier.x, carrier.y, gx, 0);
    const angle = Math.abs(Math.atan2(0 - carrier.y, Math.abs(gx - carrier.x)));
    // In the corridor right in front of goal, shoot even from a sharp angle.
    const inLane = Math.abs(carrier.y) < GOAL.halfWidth + 2;
    const nearestDef = nearestTo(carrier.x, carrier.y, opponents(carrier));
    const dDef = nearestDef ? dist(carrier.x, carrier.y, nearestDef.x, nearestDef.y) : 99;
    // A fresh steal or trap needs a beat before the shot: no instant re-shoots.
    if (dGoal < AI.shootRange && (angle < AI.shootAngle || inLane) && carrier.kickCooldown <= 0 && ownedT > 0.6) {
      // Aim at the far corner from the keeper, low or rising.
      const gk = players.find((q) => q.team !== carrier.team && q.role === 'GK');
      const cornerY = (gk && gk.y > 0 ? -1 : 1) * (GOAL.halfWidth - 0.7);
      const lift = dGoal > 14 ? 2.5 + rng() * 2 : 0.6 + rng() * 1.2;
      kickBall(carrier, gx, cornerY, 24 + rng() * 4, lift);
      return 'shoot';
    }
    if (dDef < AI.passPressure && carrier.kickCooldown <= 0) {
      // Pass to the most open teammate ahead.
      let best = null;
      let bestScore = -Infinity;
      for (const mate of teammates(carrier)) {
        if (mate.role === 'GK') continue;
        const forward = (mate.x - carrier.x) * (carrier.team === 0 ? 1 : -1);
        const defNear = nearestTo(mate.x, mate.y, opponents(carrier));
        const openness = defNear ? dist(mate.x, mate.y, defNear.x, defNear.y) : 12;
        const score = forward * 1.4 + openness * 2.2 - dist(carrier.x, carrier.y, mate.x, mate.y) * 0.25;
        if (score > bestScore) { bestScore = score; best = mate; }
      }
      if (best) {
        const d = dist(carrier.x, carrier.y, best.x, best.y);
        const lead = 0.35;
        kickBall(carrier, best.x + best.vx * lead, best.y + best.vy * lead, clamp(d * 1.0, 8, 14), 0.4);
        return 'pass';
      }
    }
    return null;
  }

  function aiDrive(p, dt) {
    const hasBall = ball.owner === p;
    const teamHasBall = ball.owner && ball.owner.team === p.team;
    const attackDir = p.team === 0 ? 1 : -1;
    if (p.role === 'GK') {
      const gx = ownGoalX(p.team);
      // Distribution: a keeper who smothers the ball passes it out at once,
      // to the most open teammate, or punts it upfield when nobody is open.
      if (hasBall) {
        if (p.kickCooldown <= 0) {
          let best = null;
          let bestScore = -Infinity;
          for (const mate of teammates(p)) {
            if (mate.role === 'GK') continue;
            const defNear = nearestTo(mate.x, mate.y, opponents(p));
            const openness = defNear ? dist(mate.x, mate.y, defNear.x, defNear.y) : 12;
            const forward = (mate.x - p.x) * attackDir;
            const score = openness * 2 + forward * 0.5 - dist(p.x, p.y, mate.x, mate.y) * 0.2;
            if (score > bestScore) { bestScore = score; best = mate; }
          }
          if (best) {
            const d = dist(p.x, p.y, best.x, best.y);
            kickBall(p, best.x + best.vx * 0.3, best.y + best.vy * 0.3, clamp(d * 1.1, 10, 19), 1.2);
          } else {
            kickBall(p, p.x + attackDir * 30, clamp(p.y, -8, 8), 18, 3);
          }
        }
        movePlayer(p, p.homeX, p.homeY, PLAYER.keeperSpeed, dt);
        return;
      }
      // Shot-stopping: dive to the predicted crossing point of an incoming shot.
      // The prediction is imperfect, so well-placed shots still beat the keeper.
      if (!ball.owner && ball.z < 1.6) {
        const vxToward = (gx - ball.x) * ball.vx;
        if (vxToward > 0 && Math.abs(ball.vx) > 4) {
          const t = (gx - ball.x) / ball.vx;
          if (t > 0 && t < 0.8) {
            const crossY = ball.y + ball.vy * t + (rng() - 0.5) * 4.4;
            if (Math.abs(crossY) < 6) {
              movePlayer(p, gx + attackDir * 1.2, clamp(crossY, -3.4, 3.4), PLAYER.keeperSpeed + 0.8, dt);
              return;
            }
          }
        }
      }
      // A keeper rushes an attacker who carries the ball right at his goal.
      if (ball.owner && ball.owner.team !== p.team && dist(ball.x, ball.y, gx, 0) < 9) {
        movePlayer(p, ball.x, ball.y, PLAYER.keeperSpeed + 1.2, dt);
        return;
      }
      const ballClose = dist(ball.x, ball.y, gx, 0) < AI.keeperRush && !ball.owner;
      if (ballClose) {
        movePlayer(p, ball.x, ball.y, PLAYER.keeperSpeed, dt);
      } else {
        const tx = gx + attackDir * 1.6;
        const ty = clamp(ball.y * 0.45, -GOAL.halfWidth, GOAL.halfWidth);
        movePlayer(p, tx, ty, PLAYER.keeperSpeed, dt);
      }
      return;
    }
    if (hasBall) {
      const action = aiShootOrPass(p);
      if (action) return action;
      // Dribble toward goal, curving to the centre — and cut inside instead of
      // getting pinned in the corner when pressed near the goal line.
      const gx = goalX(p.team);
      const nearLine = Math.abs(p.x) > FIELD.halfLength - 7 && Math.abs(p.y) > 6;
      let tx = gx;
      let ty = clamp(p.y * 0.45, -FIELD.halfWidth + 4, FIELD.halfWidth - 4);
      if (nearLine) {
        tx = gx - attackDir * 11;
        ty = 0;
      } else {
        const def = nearestTo(p.x, p.y, opponents(p));
        if (def && dist(p.x, p.y, def.x, def.y) < 4) {
          ty += (p.y > 0 ? -1 : 1) * 5;
          ty = clamp(ty, -FIELD.halfWidth + 3, FIELD.halfWidth - 3);
        }
      }
      movePlayer(p, tx, ty, PLAYER.carrySpeed, dt);
      return null;
    }
    if (teamHasBall) {
      // Support run: get open, ahead of the ball.
      const supportX = clamp(ball.x + attackDir * 10, -FIELD.halfLength + 4, FIELD.halfLength - 4);
      const laneY = p.homeY * 0.9 + (p.num % 2 === 0 ? 4 : -4);
      const tx = p.homeX * 0.55 + supportX * 0.45;
      const ty = clamp(laneY, -FIELD.halfWidth + 3, FIELD.halfWidth - 3);
      movePlayer(p, tx, ty, PLAYER.maxSpeed * 0.85, dt);
      return;
    }
    // Defending: the two nearest outfielders press, the rest hold a shifted shape.
    const chasers = players
      .filter((q) => q.team === p.team && q.role !== 'GK')
      .sort((a, b) => dist(ball.x, ball.y, a.x, a.y) - dist(ball.x, ball.y, b.x, b.y));
    const pressing = (chasers[0] === p || chasers[1] === p) && dist(ball.x, ball.y, p.x, p.y) < AI.chaseRadius;
    if (pressing) {
      const px = ball.x + ball.vx * 0.25;
      const py = ball.y + ball.vy * 0.25;
      // Pressers sprint: they must close on a dribbler faster than he advances.
      movePlayer(p, px, py, 8.2, dt);
    } else {
      const shift = clamp(ball.x * 0.35, -12, 12);
      const tx = clamp(p.homeX + shift, -FIELD.halfLength + 3, FIELD.halfLength - 3);
      const ty = clamp(p.homeY + ball.y * 0.25, -FIELD.halfWidth + 3, FIELD.halfWidth - 3);
      movePlayer(p, tx, ty, PLAYER.maxSpeed * 0.8, dt);
    }
  }

  function updateBall(dt) {
    if (ball.owner) {
      const o = ball.owner;
      const fx = Math.cos(o.face);
      const fy = -Math.sin(o.face);
      ball.x = o.x + fx * 0.62;
      ball.y = o.y + fy * 0.62;
      ball.z = 0;
      ball.vx = o.vx;
      ball.vy = o.vy;
      ball.vz = 0;
      return;
    }
    ball.vz -= BALL.gravity * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    const damp = ball.z > 0.05 ? BALL.airDamping : BALL.groundDamping;
    const f = Math.exp(-damp * dt);
    ball.vx *= f;
    ball.vy *= f;
    if (ball.z <= 0) {
      ball.z = 0;
      if (ball.vz < -1) ball.vz = -ball.vz * BALL.bounce;
      else ball.vz = 0;
      ball.vx *= 0.92;
      ball.vy *= 0.92;
    }
    // Walls bounce, except the goal mouth below the bar.
    const inMouth = Math.abs(ball.y) < GOAL.halfWidth && ball.z < GOAL.height;
    if (ball.y > FIELD.halfWidth) { ball.y = FIELD.halfWidth; ball.vy = -Math.abs(ball.vy) * 0.55; }
    if (ball.y < -FIELD.halfWidth) { ball.y = -FIELD.halfWidth; ball.vy = Math.abs(ball.vy) * 0.55; }
    if (ball.x > FIELD.halfLength) {
      if (inMouth) {
        // Inside the net: kill the ball quickly.
        ball.vx *= 0.6; ball.vy *= 0.6;
        if (ball.x > FIELD.halfLength + GOAL.depth) { ball.x = FIELD.halfLength + GOAL.depth; ball.vx = 0; }
      } else {
        ball.x = FIELD.halfLength; ball.vx = -Math.abs(ball.vx) * 0.55;
      }
    }
    if (ball.x < -FIELD.halfLength) {
      if (inMouth) {
        ball.vx *= 0.6; ball.vy *= 0.6;
        if (ball.x < -FIELD.halfLength - GOAL.depth) { ball.x = -FIELD.halfLength - GOAL.depth; ball.vx = 0; }
      } else {
        ball.x = -FIELD.halfLength; ball.vx = Math.abs(ball.vx) * 0.55;
      }
    }
  }

  function tryPickups() {
    if (ball.owner) return;
    const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    // A goalkeeper can smother a hard shot; outfielders only trap slower balls.
    const gk = players.find((q) => q.role === 'GK' && dist(ball.x, ball.y, q.x, q.y) < 0.85);
    if (gk && ball.z < 1.6) {
      ball.owner = gk;
      ball.lastTouch = gk.team;
      gk.kickCooldown = 0;
      return;
    }
    if (ball.z > 0.9) return;
    if (speed > 16) return;
    const near = nearestTo(ball.x, ball.y, players);
    if (near && dist(ball.x, ball.y, near.x, near.y) < PLAYER.pickupRadius) {
      ball.owner = near;
      ball.lastTouch = near.team;
    }
  }

  function trySteals() {
    if (!ball.owner) return;
    const carrier = ball.owner;
    if (carrier.stealCooldown > 0) return;
    for (const def of opponents(carrier)) {
      if (def.stealCooldown > 0) continue;
      if (ball.z > 0.6) continue;
      if (dist(carrier.x, carrier.y, def.x, def.y) < 1.05 && rng() < 0.02) {
        ball.owner = def;
        ball.lastTouch = def.team;
        carrier.stealCooldown = PLAYER.stealCooldown;
        def.stealCooldown = 0.5;
        def.kickAnim = 0.3;
        return;
      }
    }
  }

  function checkGoal() {
    if (ball.z >= GOAL.height) return -1;
    if (ball.x >= FIELD.halfLength && Math.abs(ball.y) < GOAL.halfWidth) return 0;
    if (ball.x <= -FIELD.halfLength && Math.abs(ball.y) < GOAL.halfWidth) return 1;
    return -1;
  }

  function onGoal(team) {
    if (team === 0) state.scoreH += 1; else state.scoreA += 1;
    state.goalScorer = team;
    state.phase = PHASE_GOAL;
    state.phaseT = 0;
    return { type: 'goal', team, scoreH: state.scoreH, scoreA: state.scoreA };
  }

  function toKickoff() {
    state.kickoffTeam = state.goalScorer === 0 ? 1 : 0;
    state.phase = PHASE_KICKOFF;
    state.phaseT = 0;
    placeFormation(state.kickoffTeam);
  }

  function step(dt, input, humanControl) {
    const events = [];
    state.phaseT += dt;
    if (state.phase === PHASE_FULLTIME) return events;
    if (state.phase === PHASE_KICKOFF) {
      updateBall(dt);
      if (state.phaseT >= KICKOFF_FREEZE) {
        state.phase = PHASE_PLAY;
        state.phaseT = 0;
        events.push({ type: 'kickoff' });
      }
      return events;
    }
    if (state.phase === PHASE_GOAL) {
      // Ball settles in the net; players idle-celebrate (render animates it).
      updateBall(dt);
      if (state.phaseT >= GOAL_FREEZE) {
        toKickoff();
        events.push({ type: 'kickoff' });
      }
      return events;
    }
    // PHASE_PLAY
    state.elapsed += dt;
    state.timeLeft = Math.max(0, MATCH_SECONDS - state.elapsed);
    if (ball.owner !== prevOwner) {
      ownedT = 0;
      prevOwner = ball.owner;
    } else if (ball.owner) {
      ownedT += dt;
    }
    if (ball.owner) {
      if (ball.owner.team === 0) state.possH += dt; else state.possA += dt;
    }
    updateControlled();
    for (const p of players) {
      if (humanControl && players.indexOf(p) === state.controlled && p.role !== 'GK') {
        const sprint = !!(input && input.sprint);
        let max = sprint && p.stamina > 1 ? PLAYER.sprintSpeed : PLAYER.maxSpeed;
        if (ball.owner === p) max = Math.min(max, PLAYER.carrySpeed + (sprint ? 1.2 : 0));
        p.sprinting = sprint && p.stamina > 1;
        if (p.sprinting) p.stamina = Math.max(0, p.stamina - 26 * dt);
        else p.stamina = Math.min(100, p.stamina + 13 * dt);
        const mx = input ? input.mx : 0;
        const my = input ? input.my : 0;
        movePlayerDir(p, mx, my, max, dt);
        if (input && input.kick && ball.owner === p && p.kickCooldown <= 0) {
          const gx = goalX(p.team);
          let tx = gx;
          let ty = 0;
          let speed = 24;
          let lift = 2.2;
          if (input.aimActive) {
            tx = input.aimX;
            ty = input.aimY;
            const d = dist(p.x, p.y, tx, ty);
            const dGoal = dist(p.x, p.y, gx, 0);
            if (d < dGoal * 0.6) {
              speed = clamp(d * 1.2, 9, 17);
              lift = 0.4;
            } else {
              speed = clamp(20 + d * 0.15, 20, BALL.maxShotSpeed);
              lift = d > 16 ? 3 : 1;
            }
          }
          kickBall(p, tx, ty, speed, lift);
          const dGoal = dist(p.x, p.y, gx, 0);
          if (dGoal < 26) {
            if (p.team === 0) state.shotsH += 1; else state.shotsA += 1;
            events.push({ type: 'shot', team: p.team });
          } else {
            events.push({ type: 'kick', team: p.team });
          }
        }
      } else {
        const acted = aiDrive(p, dt);
        if (acted === 'shoot') {
          if (p.team === 0) state.shotsH += 1; else state.shotsA += 1;
          events.push({ type: 'shot', team: p.team });
        }
      }
    }
    updateBall(dt);
    tryPickups();
    trySteals();
    const scorer = checkGoal();
    if (scorer >= 0) {
      events.push(onGoal(scorer));
      return events;
    }
    if (state.timeLeft <= 0) {
      state.phase = PHASE_FULLTIME;
      state.phaseT = 0;
      events.push({ type: 'fulltime', scoreH: state.scoreH, scoreA: state.scoreA });
    }
    return events;
  }

  function getState() {
    return {
      phase: state.phase,
      phaseT: state.phaseT,
      timeLeft: state.timeLeft,
      elapsed: state.elapsed,
      scoreH: state.scoreH,
      scoreA: state.scoreA,
      shotsH: state.shotsH,
      shotsA: state.shotsA,
      possH: state.possH,
      possA: state.possA,
      controlled: state.controlled,
      goalScorer: state.goalScorer,
      ball: { x: ball.x, y: ball.y, z: ball.z, vx: ball.vx, vy: ball.vy, owner: ball.owner ? players.indexOf(ball.owner) : -1 },
      players: players.map((p) => ({
        team: p.team, role: p.role, num: p.num,
        x: p.x, y: p.y, vx: p.vx, vy: p.vy, face: p.face,
        animPhase: p.animPhase, kickAnim: p.kickAnim, speedNow: p.speedNow,
        stamina: p.stamina,
      })),
    };
  }

  // Deterministic staging helpers for screenshots / headless tests.
  function stageGoal(team) {
    state.scoreH += team === 0 ? 1 : 0;
    state.scoreA += team === 1 ? 1 : 0;
    if (team === 0) state.shotsH += 1; else state.shotsA += 1;
    state.goalScorer = team;
    ball.owner = null;
    ball.x = team === 0 ? FIELD.halfLength + 1.2 : -FIELD.halfLength - 1.2;
    ball.y = 0.8;
    ball.z = 0.4;
    ball.vx = 0; ball.vy = 0; ball.vz = 0;
    state.phase = PHASE_GOAL;
    state.phaseT = 0.6;
  }
  function stageFulltime() {
    state.timeLeft = 0;
    state.elapsed = MATCH_SECONDS;
    state.phase = PHASE_FULLTIME;
    state.phaseT = 0;
  }

  reset(seed);
  return {
    state,
    players,
    ball,
    step,
    reset,
    getState,
    stageGoal,
    stageFulltime,
    placeFormation,
    STEP,
  };
}
