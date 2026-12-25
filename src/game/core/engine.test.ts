import { describe, expect, it } from 'vitest';
import {
  ANTI_LOOP_TRIGGER_SECONDS,
  BALL_MAX_SPEED,
  BALL_MIN_SPEED,
  HEAVY_BALL_DURATION,
  MAX_ACTIVE_BALLS,
  MULTIBALL_CAP_BONUS,
  PADDLE_BASE_WIDTH,
  PADDLE_WIDE_WIDTH,
  TIME_ATTACK_DURATION_SECONDS,
  WIDE_PADDLE_DURATION,
} from './constants';
import {
  applyAntiLoopGuard,
  applyPowerUp,
  computeLaunchVelocity,
  computeMultiplier,
  computePaddleBounceVelocity,
  createInitialState,
  getBallSpeed,
  launchBalls,
  loadNextLevel,
  resolveBrickHit,
  restartGame,
  selectPerk,
  stepGame,
  togglePause,
} from './engine';
import { LEVELS } from './levels';
import type { GameEvent } from './types';

describe('computePaddleBounceVelocity', () => {
  it('bounces straight up when hitting center', () => {
    const res = computePaddleBounceVelocity(400, 400, 100, 400);
    expect(res.ratio).toBeCloseTo(0);
    expect(res.vx).toBeCloseTo(0);
    expect(res.vy).toBeCloseTo(-400);
  });

  it('bounces left when hitting left side and right when hitting right side', () => {
    const left = computePaddleBounceVelocity(350, 400, 100, 400);
    const right = computePaddleBounceVelocity(450, 400, 100, 400);
    expect(left.ratio).toBeCloseTo(-1);
    expect(left.vx).toBeLessThan(0);
    expect(left.vy).toBeLessThan(0);
    expect(right.ratio).toBeCloseTo(1);
    expect(right.vx).toBeGreaterThan(0);
    expect(right.vy).toBeLessThan(0);
    expect(Math.hypot(left.vx, left.vy)).toBeCloseTo(400);
    expect(Math.hypot(right.vx, right.vy)).toBeCloseTo(400);
  });

  it('clamps speed safely within min and max bounds', () => {
    const low = computePaddleBounceVelocity(400, 400, 100, 50);
    const high = computePaddleBounceVelocity(400, 400, 100, 9999);
    expect(Math.hypot(low.vx, low.vy)).toBeCloseTo(BALL_MIN_SPEED);
    expect(Math.hypot(high.vx, high.vy)).toBeCloseTo(BALL_MAX_SPEED);
  });
});

describe('combo, multiplier, and brick damage', () => {
  it('raises multiplier every 3 hits and caps at 8x', () => {
    expect(computeMultiplier(0)).toBe(1);
    expect(computeMultiplier(2)).toBe(1);
    expect(computeMultiplier(3)).toBe(2);
    expect(computeMultiplier(6)).toBe(3);
    expect(computeMultiplier(99)).toBe(8);
  });

  it('damages multi-hit brick without destroying until hp reaches 0', () => {
    const state = createInitialState(0, 1);
    const armored = state.bricks.find((b) => b.maxHp === 3);
    expect(armored).toBeDefined();
    const ball = state.balls[0];
    ball.vx = 200;
    ball.vy = -300;
    const events: GameEvent[] = [];

    resolveBrickHit(state, armored!, ball, events, () => 0.99);
    expect(armored!.alive).toBe(true);
    expect(armored!.hp).toBe(2);
    expect(events[0].type).toBe('brick_damaged');

    resolveBrickHit(state, armored!, ball, events, () => 0.99);
    expect(armored!.alive).toBe(true);
    expect(armored!.hp).toBe(1);

    resolveBrickHit(state, armored!, ball, events, () => 0.99);
    expect(armored!.alive).toBe(false);
    expect(events.some((e) => e.type === 'brick_destroyed')).toBe(true);
    expect(state.combo).toBe(3);
    expect(state.multiplier).toBe(2);
    expect(state.score).toBe(armored!.scoreValue * 2);
  });

  it('accelerates ball on brick hit but never exceeds BALL_MAX_SPEED', () => {
    const state = createInitialState(0, 0);
    const ball = state.balls[0];
    ball.vx = 0;
    ball.vy = -BALL_MAX_SPEED;
    const brick = state.bricks[0];
    resolveBrickHit(state, brick, ball, [], () => 0.99);
    expect(getBallSpeed(ball)).toBeCloseTo(BALL_MAX_SPEED);
  });

  it('resets combo when ball hits paddle', () => {
    const state = createInitialState(0, 0);
    launchBalls(state);
    state.combo = 6;
    state.multiplier = 3;
    const ball = state.balls[0];
    ball.x = state.paddle.x;
    ball.y = state.paddle.y - ball.radius + 1;
    ball.vx = 0;
    ball.vy = 360;

    const events = stepGame(state, { moveDir: 0, pointerX: null, launchPressed: false }, 0.016, () => 0.99);
    expect(events.some((e) => e.type === 'paddle_hit')).toBe(true);
    expect(state.combo).toBe(0);
    expect(state.multiplier).toBe(1);
  });
});

describe('anti-loop protection', () => {
  it('nudges nearly horizontal ball after trigger duration', () => {
    const state = createInitialState(0, 0);
    const ball = state.balls[0];
    ball.vx = 400;
    ball.vy = 10; // very low vertical ratio

    const first = applyAntiLoopGuard(ball, ANTI_LOOP_TRIGGER_SECONDS / 2);
    expect(first.nudged).toBe(false);

    const second = applyAntiLoopGuard(ball, ANTI_LOOP_TRIGGER_SECONDS);
    expect(second.nudged).toBe(true);
    expect(second.axis).toBe('horizontal');
    expect(Math.abs(ball.vy)).toBeGreaterThan(80);
  });

  it('nudges nearly vertical ball after trigger duration', () => {
    const state = createInitialState(0, 0);
    const ball = state.balls[0];
    ball.vx = 5; // very low horizontal ratio
    ball.vy = -400;

    const res = applyAntiLoopGuard(ball, ANTI_LOOP_TRIGGER_SECONDS + 0.05);
    expect(res.nudged).toBe(true);
    expect(res.axis).toBe('vertical');
    expect(Math.abs(ball.vx)).toBeGreaterThan(50);
  });
});

describe('power-ups', () => {
  it('activates wide_paddle and reverts when timer expires', () => {
    const state = createInitialState(0, 0);
    applyPowerUp(state, 'wide_paddle');
    expect(state.paddle.width).toBe(PADDLE_WIDE_WIDTH);
    expect(state.timers.widePaddleRemaining).toBe(WIDE_PADDLE_DURATION);

    launchBalls(state);
    // advance in small capped steps past timer
    for (let i = 0; i < 210; i++) {
      state.balls[0].x = state.width / 2;
      state.balls[0].y = 200;
      state.balls[0].vx = 0;
      state.balls[0].vy = -300;
      stepGame(state, { moveDir: 0, pointerX: null, launchPressed: false }, 0.05, () => 0.99);
    }
    expect(state.paddle.width).toBe(PADDLE_BASE_WIDTH);
  });

  it('spawns extra balls on multiball', () => {
    const state = createInitialState(0, 0);
    launchBalls(state);
    expect(state.balls.length).toBe(1);
    applyPowerUp(state, 'multiball');
    expect(state.balls.length).toBe(3);
  });

  it('caps active balls at MAX_ACTIVE_BALLS and awards bonus score when at cap', () => {
    const state = createInitialState(0, 0);
    launchBalls(state);
    while (state.balls.length < MAX_ACTIVE_BALLS) {
      applyPowerUp(state, 'multiball');
    }
    expect(state.balls.length).toBe(MAX_ACTIVE_BALLS);

    const scoreBefore = state.score;
    const events: GameEvent[] = [];
    applyPowerUp(state, 'multiball', events);
    expect(state.balls.length).toBe(MAX_ACTIVE_BALLS);
    expect(state.score).toBe(scoreBefore + MULTIBALL_CAP_BONUS);
    expect(events.filter((e) => e.type === 'new_best').length).toBe(1);
  });

  it('emits ball_launched when multiball is applied during ready phase', () => {
    const state = createInitialState(0, 0);
    const events: GameEvent[] = [];
    applyPowerUp(state, 'multiball', events);
    expect(state.phase).toBe('playing');
    expect(events.some((e) => e.type === 'ball_launched')).toBe(true);
  });

  it('makes heavy_ball destroy armored brick in a single hit', () => {
    const state = createInitialState(0, 2);
    const armored = state.bricks.find((b) => b.maxHp === 3);
    expect(armored).toBeDefined();
    applyPowerUp(state, 'heavy_ball');
    expect(state.timers.heavyBallRemaining).toBe(HEAVY_BALL_DURATION);
    expect(state.balls[0].heavy).toBe(true);

    resolveBrickHit(state, armored!, state.balls[0], [], () => 0.99);
    expect(armored!.alive).toBe(false);
    expect(armored!.hp).toBe(0);
  });
});

describe('level transitions, endless mode, and game over', () => {
  it('clears level and advances seamlessly into procedural endless mode past stage 3', () => {
    const state = createInitialState(0, 0);
    launchBalls(state);
    for (const brick of state.bricks) {
      brick.alive = false;
    }

    const clearEvents = stepGame(state, { moveDir: 0, pointerX: null, launchPressed: false }, 0.016);
    expect(state.phase).toBe('level_clear');
    expect(clearEvents.some((e) => e.type === 'level_cleared')).toBe(true);

    loadNextLevel(state);
    expect(state.levelIndex).toBe(1);
    expect(state.levelName).toBe('BASTION');
    expect(state.phase).toBe('ready');

    // Jump to final handcrafted stage (CITADEL) and advance into ENDLESS 4
    const finalHandcrafted = createInitialState(state.score, LEVELS.length - 1);
    launchBalls(finalHandcrafted);
    for (const brick of finalHandcrafted.bricks) {
      brick.alive = false;
    }
    const clearStage3 = stepGame(finalHandcrafted, { moveDir: 0, pointerX: null, launchPressed: false }, 0.016);
    expect(finalHandcrafted.phase).toBe('level_clear');
    expect(clearStage3.some((e) => e.type === 'level_cleared')).toBe(true);

    loadNextLevel(finalHandcrafted, () => 0.42);
    expect(finalHandcrafted.levelIndex).toBe(LEVELS.length);
    expect(finalHandcrafted.levelName).toBe(`ENDLESS ${LEVELS.length + 1}`);
    expect(finalHandcrafted.bricks.length).toBeGreaterThan(0);
    expect(finalHandcrafted.phase).toBe('ready');
  });

  it('tilts opening launch velocity deterministically based on paddle position', () => {
    const left = computeLaunchVelocity(100, 800);
    const center = computeLaunchVelocity(400, 800);
    const right = computeLaunchVelocity(700, 800);
    expect(left.vx).toBeLessThan(0);
    expect(center.vx).toBeCloseTo(0);
    expect(right.vx).toBeGreaterThan(0);
    expect(left.vy).toBeLessThan(0);
    expect(right.vy).toBeLessThan(0);
  });

  it('prevents paddle tunneling at BALL_MAX_SPEED on large dt via sub-stepping', () => {
    const state = createInitialState(0, 0);
    launchBalls(state);
    const ball = state.balls[0];
    // Position just above paddle moving downward at max speed (660 * 0.05 = 33px > paddle height 16px)
    ball.x = state.paddle.x;
    ball.y = state.paddle.y - ball.radius - 10;
    ball.vx = 0;
    ball.vy = BALL_MAX_SPEED;

    const events = stepGame(state, { moveDir: 0, pointerX: null, launchPressed: false }, 0.05, () => 0.99);
    expect(events.some((e) => e.type === 'paddle_hit')).toBe(true);
    expect(ball.vy).toBeLessThan(0);
    expect(state.lives).toBe(3);
  });

  it('detonates 3x3 neighbors on bomb brick hit and chains into adjacent bombs', () => {
    const state = createInitialState(0, 0);
    // Replace two adjacent bricks with bombs and keep a common neighbor
    const b1 = state.bricks.find((b) => b.row === 1 && b.col === 4)!;
    const b2 = state.bricks.find((b) => b.row === 1 && b.col === 5)!;
    const neighbor = state.bricks.find((b) => b.row === 1 && b.col === 6)!;
    b1.kind = 'bomb';
    b1.hp = 1;
    b1.maxHp = 1;
    b2.kind = 'bomb';
    b2.hp = 1;
    b2.maxHp = 1;

    const ball = state.balls[0];
    ball.vx = 0;
    ball.vy = -360;
    const events: GameEvent[] = [];

    resolveBrickHit(state, b1, ball, events, () => 0.99);
    expect(b1.alive).toBe(false);
    expect(b2.alive).toBe(false);
    expect(neighbor.alive).toBe(false);
    expect(events.filter((e) => e.type === 'bomb_exploded').length).toBeGreaterThanOrEqual(2);
  });

  it('freezes simulation when paused', () => {
    const state = createInitialState(0, 0);
    launchBalls(state);
    const startX = state.balls[0].x;
    const startY = state.balls[0].y;

    expect(togglePause(state)).toBe(true);
    const events = stepGame(state, { moveDir: 1, pointerX: null, launchPressed: false }, 0.05);
    expect(events).toEqual([]);
    expect(state.balls[0].x).toBe(startX);
    expect(state.balls[0].y).toBe(startY);

    expect(togglePause(state)).toBe(false);
  });

  it('emits live new_best event once when surpassing initial best score', () => {
    const state = createInitialState(100, 0);
    const ball = state.balls[0];
    ball.vx = 0;
    ball.vy = -360;
    const events: GameEvent[] = [];

    resolveBrickHit(state, state.bricks[0], ball, events, () => 0.99);
    resolveBrickHit(state, state.bricks[1], ball, events, () => 0.99);
    resolveBrickHit(state, state.bricks[2], ball, events, () => 0.99);

    expect(state.bestScore).toBeGreaterThan(100);
    expect(events.filter((e) => e.type === 'new_best').length).toBe(1);
  });

  it('emits new_best once for first-time player when initialBestScore is 0', () => {
    const state = createInitialState(0, 0);
    const ball = state.balls[0];
    ball.vx = 0;
    ball.vy = -360;
    const events: GameEvent[] = [];

    resolveBrickHit(state, state.bricks[0], ball, events, () => 0.99);
    resolveBrickHit(state, state.bricks[1], ball, events, () => 0.99);

    expect(state.bestScore).toBeGreaterThan(0);
    expect(events.filter((e) => e.type === 'new_best').length).toBe(1);
  });

  it('loses lives when ball falls below bottom and triggers game_over at 0 lives', () => {
    const state = createInitialState(0, 0);
    state.lives = 1;
    launchBalls(state);
    state.balls[0].y = state.height + 50;

    const events = stepGame(state, { moveDir: 0, pointerX: null, launchPressed: false }, 0.016);
    expect(state.lives).toBe(0);
    expect(state.phase).toBe('game_over');
    expect(events.some((e) => e.type === 'game_over')).toBe(true);

    const restarted = restartGame(state);
    expect(restarted.phase).toBe('ready');
    expect(restarted.lives).toBe(3);
    expect(restarted.levelIndex).toBe(0);
    expect(restarted.score).toBe(0);
  });
});

describe('roguelite perks and time attack mode', () => {
  it('selectPerk applies magnetic perk for a permanently wider paddle', () => {
    const state = createInitialState(0, 0);
    state.phase = 'perk_select';
    state.perkChoices = ['magnetic', 'overcharge', 'electric'];

    const selected = selectPerk(state, 'magnetic');
    expect(selected).toBe(true);
    expect(state.activePerks).toEqual(['magnetic']);
    expect(state.paddle.baseWidth).toBe(Math.round(PADDLE_BASE_WIDTH * 1.18));
    expect(state.paddle.width).toBe(Math.round(PADDLE_BASE_WIDTH * 1.18));
    expect(state.phase).toBe('ready');
    expect(state.levelIndex).toBe(1);
  });

  it('selectPerk applies overcharge score boost on destroyed bricks', () => {
    const state = createInitialState(0, 0);
    const brick = state.bricks[0];
    const baseScoreValue = brick.scoreValue;
    state.phase = 'perk_select';
    state.perkChoices = ['overcharge', 'magnetic', 'piercing'];

    expect(selectPerk(state, 'overcharge')).toBe(true);
    expect(state.activePerks).toEqual(['overcharge']);

    const nextBrick = state.bricks.find((b) => b.hp === 1 && b.kind === 'normal')!;
    const ball = state.balls[0];
    ball.vx = 0;
    ball.vy = -360;
    resolveBrickHit(state, nextBrick, ball, [], () => 0.99);
    expect(state.score).toBe(Math.round(nextBrick.scoreValue * 1.25));
    expect(baseScoreValue).toBeGreaterThan(0);
  });

  it('electric perk zaps an adjacent living brick for 1 damage on hit', () => {
    const state = createInitialState(0, 0);
    state.phase = 'perk_select';
    state.perkChoices = ['electric', 'magnetic', 'overcharge'];
    expect(selectPerk(state, 'electric')).toBe(true);

    const origin = state.bricks.find((b) => b.row === 1 && b.col === 4)!;
    const neighbor = state.bricks.find((b) => b.row === 1 && b.col === 5)!;
    origin.kind = 'normal';
    origin.hp = 1;
    origin.maxHp = 1;
    neighbor.kind = 'normal';
    neighbor.hp = 2;
    neighbor.maxHp = 2;
    // Isolate origin so only `neighbor` is adjacent
    for (const b of state.bricks) {
      if (b.id !== origin.id && b.id !== neighbor.id) {
        b.alive = false;
      }
    }

    const ball = state.balls[0];
    ball.vx = 0;
    ball.vy = -360;
    const events: GameEvent[] = [];
    resolveBrickHit(state, origin, ball, events, () => 0.99);

    expect(origin.alive).toBe(false);
    expect(neighbor.hp).toBe(1);
    expect(neighbor.alive).toBe(true);
    expect(events.some((e) => e.type === 'perk_zap')).toBe(true);
  });

  it('time_attack mode counts down timeRemaining and transitions to game_over at 0', () => {
    const state = createInitialState(0, 0, Math.random, 'time_attack');
    expect(state.mode).toBe('time_attack');
    expect(state.timeRemaining).toBe(TIME_ATTACK_DURATION_SECONDS);

    launchBalls(state);
    // Keep ball safely above bottom while draining timer
    state.balls[0].x = state.width / 2;
    state.balls[0].y = 200;
    state.balls[0].vx = 0;
    state.balls[0].vy = -300;
    state.timeRemaining = 0.08;

    const firstEvents = stepGame(state, { moveDir: 0, pointerX: null, launchPressed: false }, 0.05, () => 0.99);
    expect(state.phase).toBe('playing');
    expect(state.timeRemaining).toBeCloseTo(0.03);
    expect(firstEvents.some((e) => e.type === 'game_over')).toBe(false);

    const endEvents = stepGame(state, { moveDir: 0, pointerX: null, launchPressed: false }, 0.05, () => 0.99);
    expect(state.timeRemaining).toBe(0);
    expect(state.phase).toBe('game_over');
    expect(endEvents.some((e) => e.type === 'game_over')).toBe(true);
  });
});
