import {
  ANTI_LOOP_MIN_VX_RATIO,
  ANTI_LOOP_MIN_VY_RATIO,
  ANTI_LOOP_NUDGE_VX,
  ANTI_LOOP_NUDGE_VY,
  ANTI_LOOP_TRIGGER_SECONDS,
  BALL_INITIAL_SPEED,
  BALL_MAX_BOUNCE_ANGLE_DEG,
  BALL_MAX_SPEED,
  BALL_MAX_SUBSTEP_DIST,
  BALL_MIN_SPEED,
  BALL_RADIUS,
  BALL_SPEED_INCREMENT_BRICK,
  BALL_SPEED_INCREMENT_COMBO,
  COMBO_MULTIPLIER_STEP,
  HEAVY_BALL_DURATION,
  HUD_HEIGHT,
  INITIAL_LIVES,
  LEVEL_CLEAR_BONUS_BASE,
  LEVEL_CLEAR_DELAY_SECONDS,
  MAX_ACTIVE_BALLS,
  MAX_MULTIPLIER,
  MULTIBALL_CAP_BONUS,
  MULTIBALL_COUNT,
  PADDLE_BASE_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_SPEED,
  PADDLE_WIDE_WIDTH,
  PADDLE_Y,
  POWERUP_DROP_CHANCE,
  POWERUP_FALL_SPEED,
  POWERUP_RADIUS,
  WIDE_PADDLE_DURATION,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants';
import { LEVELS, buildLevelBricks } from './levels';
import type { Ball, Brick, GameEvent, GameState, InputState, PowerUpType } from './types';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function getBallSpeed(ball: Pick<Ball, 'vx' | 'vy'>): number {
  return Math.hypot(ball.vx, ball.vy);
}

export function setBallSpeed(ball: Ball, targetSpeed: number): void {
  const clamped = clamp(targetSpeed, BALL_MIN_SPEED, BALL_MAX_SPEED);
  const current = getBallSpeed(ball);
  if (current <= 0.0001) {
    ball.vx = 0;
    ball.vy = -clamped;
    return;
  }
  const scale = clamped / current;
  ball.vx *= scale;
  ball.vy *= scale;
}

export function computeMultiplier(combo: number): number {
  if (combo <= 0) return 1;
  return clamp(1 + Math.floor(combo / COMBO_MULTIPLIER_STEP), 1, MAX_MULTIPLIER);
}

export function computePaddleBounceVelocity(
  ballX: number,
  paddleX: number,
  paddleWidth: number,
  currentSpeed: number,
): { vx: number; vy: number; ratio: number } {
  const halfWidth = Math.max(1, paddleWidth / 2);
  const ratio = clamp((ballX - paddleX) / halfWidth, -1, 1);
  const maxRad = (BALL_MAX_BOUNCE_ANGLE_DEG * Math.PI) / 180;
  const angle = ratio * maxRad;
  const speed = clamp(currentSpeed, BALL_MIN_SPEED, BALL_MAX_SPEED);
  return {
    vx: Math.sin(angle) * speed,
    vy: -Math.cos(angle) * speed,
    ratio,
  };
}

export function applyAntiLoopGuard(
  ball: Ball,
  dt: number,
): { nudged: boolean; axis: 'horizontal' | 'vertical' | null } {
  const speed = getBallSpeed(ball);
  if (speed <= 0.0001) return { nudged: false, axis: null };

  const vyRatio = Math.abs(ball.vy) / speed;
  const vxRatio = Math.abs(ball.vx) / speed;

  if (vyRatio < ANTI_LOOP_MIN_VY_RATIO) {
    ball.antiLoopTimerH += dt;
    if (ball.antiLoopTimerH >= ANTI_LOOP_TRIGGER_SECONDS) {
      const signY = ball.vy >= 0 ? 1 : -1;
      ball.vy = signY * Math.max(Math.abs(ball.vy), ANTI_LOOP_NUDGE_VY);
      setBallSpeed(ball, speed);
      ball.antiLoopTimerH = 0;
      return { nudged: true, axis: 'horizontal' };
    }
  } else {
    ball.antiLoopTimerH = 0;
  }

  if (vxRatio < ANTI_LOOP_MIN_VX_RATIO) {
    ball.antiLoopTimerV += dt;
    if (ball.antiLoopTimerV >= ANTI_LOOP_TRIGGER_SECONDS) {
      const signX = ball.vx >= 0 ? 1 : -1;
      ball.vx = signX * Math.max(Math.abs(ball.vx), ANTI_LOOP_NUDGE_VX);
      setBallSpeed(ball, speed);
      ball.antiLoopTimerV = 0;
      return { nudged: true, axis: 'vertical' };
    }
  } else {
    ball.antiLoopTimerV = 0;
  }

  return { nudged: false, axis: null };
}

function createStuckBall(id: number, paddleX: number, paddleY: number, heavy: boolean): Ball {
  return {
    id,
    x: paddleX,
    y: paddleY - BALL_RADIUS - 1,
    vx: 0,
    vy: 0,
    radius: BALL_RADIUS,
    stuckToPaddle: true,
    stuckOffsetX: 0,
    antiLoopTimerH: 0,
    antiLoopTimerV: 0,
    heavy,
  };
}

export function createInitialState(bestScore = 0, levelIndex = 0, rng: () => number = Math.random): GameState {
  const safeLevel = Math.max(0, levelIndex);
  const { bricks, nextId, name } = buildLevelBricks(safeLevel, 1, rng);
  const paddleX = WORLD_WIDTH / 2;
  const sanitizedBest = Math.max(0, Math.floor(bestScore));

  return {
    phase: 'ready',
    paused: false,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    levelIndex: safeLevel,
    levelName: name,
    totalHandcraftedLevels: LEVELS.length,
    score: 0,
    bestScore: sanitizedBest,
    initialBestScore: sanitizedBest,
    newBestAnnounced: false,
    lives: INITIAL_LIVES,
    combo: 0,
    multiplier: 1,
    paddle: {
      x: paddleX,
      y: PADDLE_Y,
      width: PADDLE_BASE_WIDTH,
      baseWidth: PADDLE_BASE_WIDTH,
      height: PADDLE_HEIGHT,
      speed: PADDLE_SPEED,
    },
    balls: [createStuckBall(nextId, paddleX, PADDLE_Y, false)],
    bricks,
    powerUps: [],
    timers: {
      widePaddleRemaining: 0,
      heavyBallRemaining: 0,
    },
    nextEntityId: nextId + 1,
    levelClearTimer: 0,
  };
}

export function restartGame(state: GameState, rng: () => number = Math.random): GameState {
  const bestScore = Math.max(state.bestScore, state.score);
  return createInitialState(bestScore, 0, rng);
}

export function computeLaunchVelocity(paddleX: number, worldWidth: number): { vx: number; vy: number } {
  // Subtle player-controlled aim: shifting paddle left/right tilts the opening angle slightly
  const normalized = clamp((paddleX - worldWidth / 2) / (worldWidth / 2), -1, 1);
  const angle = normalized * 0.42; // max ~24 deg
  return {
    vx: Math.sin(angle) * BALL_INITIAL_SPEED,
    vy: -Math.cos(angle) * BALL_INITIAL_SPEED,
  };
}

export function setPaused(state: GameState, paused: boolean): void {
  if (state.phase === 'game_over') {
    state.paused = false;
    return;
  }
  state.paused = paused;
}

export function togglePause(state: GameState): boolean {
  setPaused(state, !state.paused);
  return state.paused;
}

export function launchBalls(state: GameState, events: GameEvent[] = []): void {
  if (state.phase !== 'ready' || state.paused) return;

  let launched = false;
  for (const ball of state.balls) {
    if (!ball.stuckToPaddle) continue;
    ball.stuckToPaddle = false;
    const vel = computeLaunchVelocity(state.paddle.x, state.width);
    ball.vx = vel.vx;
    ball.vy = vel.vy;
    events.push({ type: 'ball_launched', ballId: ball.id });
    launched = true;
  }

  if (launched) {
    state.phase = 'playing';
  }
}

function updateBestScore(state: GameState, events: GameEvent[]): boolean {
  if (state.score > state.bestScore) {
    state.bestScore = state.score;
    if (!state.newBestAnnounced && state.score > 0) {
      state.newBestAnnounced = true;
      events.push({ type: 'new_best', score: state.bestScore });
    }
    return true;
  }
  return false;
}

function updatePaddle(state: GameState, input: InputState, dt: number): void {
  const half = state.paddle.width / 2;
  if (input.pointerX !== null) {
    state.paddle.x = clamp(input.pointerX, half, state.width - half);
  } else if (input.moveDir !== 0) {
    state.paddle.x = clamp(state.paddle.x + input.moveDir * state.paddle.speed * dt, half, state.width - half);
  }

  for (const ball of state.balls) {
    if (ball.stuckToPaddle) {
      ball.x = clamp(state.paddle.x + ball.stuckOffsetX, ball.radius, state.width - ball.radius);
      ball.y = state.paddle.y - ball.radius - 1;
    }
  }
}

function tickPowerUpTimers(state: GameState, dt: number): void {
  if (state.timers.widePaddleRemaining > 0) {
    state.timers.widePaddleRemaining = Math.max(0, state.timers.widePaddleRemaining - dt);
    if (state.timers.widePaddleRemaining === 0) {
      state.paddle.width = state.paddle.baseWidth;
      const half = state.paddle.width / 2;
      state.paddle.x = clamp(state.paddle.x, half, state.width - half);
    }
  }

  if (state.timers.heavyBallRemaining > 0) {
    state.timers.heavyBallRemaining = Math.max(0, state.timers.heavyBallRemaining - dt);
    if (state.timers.heavyBallRemaining === 0) {
      for (const ball of state.balls) {
        ball.heavy = false;
      }
    }
  }
}

function choosePowerUpType(rng: () => number): PowerUpType {
  const r = rng();
  if (r < 0.36) return 'wide_paddle';
  if (r < 0.72) return 'multiball';
  return 'heavy_ball';
}

export function applyPowerUp(state: GameState, type: PowerUpType, events: GameEvent[] = []): void {
  if (type === 'wide_paddle') {
    state.timers.widePaddleRemaining = WIDE_PADDLE_DURATION;
    state.paddle.width = PADDLE_WIDE_WIDTH;
    const half = state.paddle.width / 2;
    state.paddle.x = clamp(state.paddle.x, half, state.width - half);
    return;
  }

  if (type === 'heavy_ball') {
    state.timers.heavyBallRemaining = HEAVY_BALL_DURATION;
    for (const ball of state.balls) {
      ball.heavy = true;
    }
    return;
  }

  const source = state.balls[0];
  if (!source) return;

  const availableSlots = MAX_ACTIVE_BALLS - state.balls.length;
  if (availableSlots <= 0) {
    state.score += MULTIBALL_CAP_BONUS;
    updateBestScore(state, events);
    return;
  }

  const spawnCount = Math.min(MULTIBALL_COUNT, availableSlots);
  const baseSpeed = source.stuckToPaddle ? BALL_INITIAL_SPEED : getBallSpeed(source);
  const baseAngle = source.stuckToPaddle ? 0 : Math.atan2(source.vx, -source.vy);
  const offsets = [-0.42, 0.42];

  for (let i = 0; i < spawnCount; i++) {
    const angle = baseAngle + offsets[i % offsets.length];
    state.balls.push({
      id: state.nextEntityId++,
      x: source.x,
      y: source.y,
      vx: Math.sin(angle) * baseSpeed,
      vy: -Math.cos(angle) * baseSpeed,
      radius: BALL_RADIUS,
      stuckToPaddle: false,
      stuckOffsetX: 0,
      antiLoopTimerH: 0,
      antiLoopTimerV: 0,
      heavy: state.timers.heavyBallRemaining > 0,
    });
  }

  if (state.phase === 'ready') {
    launchBalls(state, events);
  }
}

function destroyBrickAndEmit(
  state: GameState,
  brick: Brick,
  ballSpeed: number,
  events: GameEvent[],
  rng: () => number,
  allowPowerUp: boolean,
): void {
  brick.alive = false;
  brick.hp = 0;
  const points = brick.scoreValue * state.multiplier;
  state.score += points;
  updateBestScore(state, events);

  events.push({
    type: 'brick_destroyed',
    brickId: brick.id,
    x: brick.x + brick.width / 2,
    y: brick.y + brick.height / 2,
    width: brick.width,
    height: brick.height,
    color: brick.color,
    maxHp: brick.maxHp,
    kind: brick.kind,
    points,
    combo: state.combo,
    multiplier: state.multiplier,
    speed: ballSpeed,
  });

  if (allowPowerUp && rng() < POWERUP_DROP_CHANCE) {
    const powerUp = choosePowerUpType(rng);
    const dropId = state.nextEntityId++;
    state.powerUps.push({
      id: dropId,
      type: powerUp,
      x: brick.x + brick.width / 2,
      y: brick.y + brick.height / 2,
      vy: POWERUP_FALL_SPEED,
      radius: POWERUP_RADIUS,
      active: true,
    });
    events.push({
      type: 'powerup_spawned',
      dropId,
      powerUp,
      x: brick.x + brick.width / 2,
      y: brick.y + brick.height / 2,
    });
  }
}

function triggerBombExplosion(
  state: GameState,
  originBrick: Brick,
  ballSpeed: number,
  events: GameEvent[],
  rng: () => number,
): void {
  const queue: Brick[] = [originBrick];
  const detonated = new Set<number>([originBrick.id]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    let affected = 0;

    for (const neighbor of state.bricks) {
      if (!neighbor.alive) continue;
      const inRange =
        Math.abs(neighbor.row - current.row) <= 1 && Math.abs(neighbor.col - current.col) <= 1;
      if (!inRange) continue;

      neighbor.hp -= neighbor.kind === 'bomb' ? neighbor.hp : 2;
      if (neighbor.hp <= 0) {
        state.combo += 1;
        state.multiplier = computeMultiplier(state.combo);
        destroyBrickAndEmit(state, neighbor, ballSpeed, events, rng, false);
        affected += 1;

        if (neighbor.kind === 'bomb' && !detonated.has(neighbor.id)) {
          detonated.add(neighbor.id);
          queue.push(neighbor);
        }
      } else {
        events.push({
          type: 'brick_damaged',
          brickId: neighbor.id,
          x: neighbor.x + neighbor.width / 2,
          y: neighbor.y + neighbor.height / 2,
          color: neighbor.color,
          hpRemaining: neighbor.hp,
          maxHp: neighbor.maxHp,
          combo: state.combo,
          speed: ballSpeed,
        });
        affected += 1;
      }
    }

    events.push({
      type: 'bomb_exploded',
      x: current.x + current.width / 2,
      y: current.y + current.height / 2,
      destroyedCount: affected,
    });
  }
}

export function resolveBrickHit(
  state: GameState,
  brick: Brick,
  ball: Ball,
  events: GameEvent[],
  rng: () => number = Math.random,
): void {
  if (!brick.alive) return;

  const damage = ball.heavy || brick.kind === 'bomb' ? brick.hp : 1;
  brick.hp -= damage;
  ball.antiLoopTimerH = 0;
  ball.antiLoopTimerV = 0;

  state.combo += 1;
  state.multiplier = computeMultiplier(state.combo);

  const nextSpeed = getBallSpeed(ball) + BALL_SPEED_INCREMENT_BRICK + Math.min(state.combo, 8) * BALL_SPEED_INCREMENT_COMBO;
  setBallSpeed(ball, nextSpeed);
  const updatedSpeed = getBallSpeed(ball);

  if (brick.hp <= 0) {
    destroyBrickAndEmit(state, brick, updatedSpeed, events, rng, true);
    if (brick.kind === 'bomb') {
      triggerBombExplosion(state, brick, updatedSpeed, events, rng);
    }
  } else {
    events.push({
      type: 'brick_damaged',
      brickId: brick.id,
      x: brick.x + brick.width / 2,
      y: brick.y + brick.height / 2,
      color: brick.color,
      hpRemaining: brick.hp,
      maxHp: brick.maxHp,
      combo: state.combo,
      speed: updatedSpeed,
    });
  }
}

function advanceLevel(state: GameState, events: GameEvent[]): void {
  const bonus = LEVEL_CLEAR_BONUS_BASE * (state.levelIndex + 1);
  state.score += bonus;
  updateBestScore(state, events);

  state.phase = 'level_clear';
  state.levelClearTimer = LEVEL_CLEAR_DELAY_SECONDS;
  state.powerUps = [];
  events.push({ type: 'level_cleared', levelIndex: state.levelIndex, bonus });
}

export function loadNextLevel(state: GameState, rng: () => number = Math.random): void {
  const nextIndex = state.levelIndex + 1;
  const { bricks, nextId, name } = buildLevelBricks(nextIndex, state.nextEntityId, rng);
  state.levelIndex = nextIndex;
  state.levelName = name;
  state.bricks = bricks;
  state.nextEntityId = nextId + 1;
  state.powerUps = [];
  state.combo = 0;
  state.multiplier = 1;
  state.timers.widePaddleRemaining = 0;
  state.timers.heavyBallRemaining = 0;
  state.paddle.width = state.paddle.baseWidth;
  state.paddle.x = state.width / 2;
  state.balls = [createStuckBall(nextId, state.paddle.x, state.paddle.y, false)];
  state.phase = 'ready';
}

function resolveBallBrickCollisions(state: GameState, ball: Ball, events: GameEvent[], rng: () => number): void {
  for (const brick of state.bricks) {
    if (!brick.alive) continue;

    const closestX = clamp(ball.x, brick.x, brick.x + brick.width);
    const closestY = clamp(ball.y, brick.y, brick.y + brick.height);
    const dx = ball.x - closestX;
    const dy = ball.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq > ball.radius * ball.radius) continue;

    if (!ball.heavy) {
      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = ball.radius - dist;
        ball.x += nx * overlap;
        ball.y += ny * overlap;

        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
        }
      } else {
        const overlapLeft = ball.x + ball.radius - brick.x;
        const overlapRight = brick.x + brick.width - (ball.x - ball.radius);
        const overlapTop = ball.y + ball.radius - brick.y;
        const overlapBottom = brick.y + brick.height - (ball.y - ball.radius);
        const minOverlapX = Math.min(overlapLeft, overlapRight);
        const minOverlapY = Math.min(overlapTop, overlapBottom);

        if (minOverlapX < minOverlapY) {
          ball.vx = -ball.vx;
          ball.x += overlapLeft < overlapRight ? -overlapLeft : overlapRight;
        } else {
          ball.vy = -ball.vy;
          ball.y += overlapTop < overlapBottom ? -overlapTop : overlapBottom;
        }
      }
    }

    resolveBrickHit(state, brick, ball, events, rng);

    if (!ball.heavy) {
      break;
    }
  }
}

function stepBallSubstep(state: GameState, ball: Ball, subDt: number, events: GameEvent[], rng: () => number): boolean {
  ball.x += ball.vx * subDt;
  ball.y += ball.vy * subDt;

  // Wall collisions
  if (ball.x - ball.radius <= 0) {
    ball.x = ball.radius;
    ball.vx = Math.abs(ball.vx);
    events.push({ type: 'wall_hit', wall: 'left', x: ball.x, y: ball.y, speed: getBallSpeed(ball) });
  } else if (ball.x + ball.radius >= state.width) {
    ball.x = state.width - ball.radius;
    ball.vx = -Math.abs(ball.vx);
    events.push({ type: 'wall_hit', wall: 'right', x: ball.x, y: ball.y, speed: getBallSpeed(ball) });
  }

  if (ball.y - ball.radius <= HUD_HEIGHT) {
    ball.y = HUD_HEIGHT + ball.radius;
    ball.vy = Math.abs(ball.vy);
    events.push({ type: 'wall_hit', wall: 'top', x: ball.x, y: ball.y, speed: getBallSpeed(ball) });
  }

  // Paddle collision (only when descending)
  const pLeft = state.paddle.x - state.paddle.width / 2;
  const pRight = state.paddle.x + state.paddle.width / 2;
  if (
    ball.vy > 0 &&
    ball.y + ball.radius >= state.paddle.y &&
    ball.y - ball.radius <= state.paddle.y + state.paddle.height &&
    ball.x + ball.radius >= pLeft &&
    ball.x - ball.radius <= pRight
  ) {
    const speed = getBallSpeed(ball);
    const bounce = computePaddleBounceVelocity(ball.x, state.paddle.x, state.paddle.width, speed);
    ball.vx = bounce.vx;
    ball.vy = bounce.vy;
    ball.y = state.paddle.y - ball.radius - 0.5;
    ball.antiLoopTimerH = 0;
    ball.antiLoopTimerV = 0;
    state.combo = 0;
    state.multiplier = 1;
    events.push({ type: 'paddle_hit', x: ball.x, y: state.paddle.y, speed, ratio: bounce.ratio });
  }

  // Brick collisions
  resolveBallBrickCollisions(state, ball, events, rng);

  // Return false if ball fell below bottom
  return ball.y - ball.radius <= state.height;
}

export function stepGame(
  state: GameState,
  input: InputState,
  dtRaw: number,
  rng: () => number = Math.random,
): GameEvent[] {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  const events: GameEvent[] = [];

  if (state.paused || state.phase === 'game_over') {
    return events;
  }

  if (state.phase === 'level_clear') {
    state.levelClearTimer -= dt;
    if (state.levelClearTimer <= 0) {
      loadNextLevel(state, rng);
    }
    return events;
  }

  updatePaddle(state, input, dt);
  tickPowerUpTimers(state, dt);

  if (state.phase === 'ready') {
    if (input.launchPressed) {
      launchBalls(state, events);
    }
    return events;
  }

  // Update power-up drops
  const paddleLeft = state.paddle.x - state.paddle.width / 2;
  const paddleRight = state.paddle.x + state.paddle.width / 2;

  for (const drop of state.powerUps) {
    if (!drop.active) continue;
    drop.y += drop.vy * dt;

    const hitPaddleX = drop.x + drop.radius >= paddleLeft && drop.x - drop.radius <= paddleRight;
    const hitPaddleY = drop.y + drop.radius >= state.paddle.y && drop.y - drop.radius <= state.paddle.y + state.paddle.height;

    if (hitPaddleX && hitPaddleY) {
      drop.active = false;
      applyPowerUp(state, drop.type, events);
      events.push({ type: 'powerup_collected', powerUp: drop.type, x: drop.x, y: drop.y });
      continue;
    }

    if (drop.y - drop.radius > state.height) {
      drop.active = false;
    }
  }
  state.powerUps = state.powerUps.filter((d) => d.active);

  // Update balls with sub-stepping to prevent tunneling at high speed / low FPS
  const survivingBalls: Ball[] = [];
  for (const ball of state.balls) {
    if (ball.stuckToPaddle) {
      survivingBalls.push(ball);
      continue;
    }

    const totalDist = getBallSpeed(ball) * dt;
    const substeps = Math.max(1, Math.ceil(totalDist / BALL_MAX_SUBSTEP_DIST));
    const subDt = dt / substeps;
    let alive = true;

    for (let s = 0; s < substeps; s++) {
      alive = stepBallSubstep(state, ball, subDt, events, rng);
      if (!alive) break;
    }

    if (!alive) continue;

    // Anti-loop guard once per frame
    const nudge = applyAntiLoopGuard(ball, dt);
    if (nudge.nudged && nudge.axis) {
      events.push({ type: 'anti_loop_nudge', axis: nudge.axis, ballId: ball.id });
    }

    survivingBalls.push(ball);
  }

  state.balls = survivingBalls;

  // Check level clear
  const hasAliveBricks = state.bricks.some((b) => b.alive);
  if (!hasAliveBricks) {
    advanceLevel(state, events);
    return events;
  }

  // Check life lost
  if (state.balls.length === 0) {
    state.lives -= 1;
    state.combo = 0;
    state.multiplier = 1;
    events.push({ type: 'life_lost', livesRemaining: state.lives });

    if (state.lives <= 0) {
      state.phase = 'game_over';
      const newBest = state.score > state.initialBestScore;
      events.push({ type: 'game_over', score: state.score, bestScore: state.bestScore, newBest });
    } else {
      state.timers.widePaddleRemaining = 0;
      state.timers.heavyBallRemaining = 0;
      state.paddle.width = state.paddle.baseWidth;
      state.balls = [createStuckBall(state.nextEntityId++, state.paddle.x, state.paddle.y, false)];
      state.phase = 'ready';
    }
  }

  return events;
}
