export type GamePhase = 'ready' | 'playing' | 'level_clear' | 'perk_select' | 'game_over';

export type GameMode = 'classic' | 'time_attack';

export type PerkId = 'piercing' | 'electric' | 'magnetic' | 'overcharge';

export type BrickKind = 'normal' | 'bomb';

export type PowerUpType = 'wide_paddle' | 'multiball' | 'heavy_ball';

export interface Paddle {
  x: number; // center X
  y: number; // top Y
  width: number;
  baseWidth: number;
  height: number;
  speed: number;
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  stuckToPaddle: boolean;
  stuckOffsetX: number;
  antiLoopTimerH: number;
  antiLoopTimerV: number;
  heavy: boolean;
}

export interface Brick {
  id: number;
  row: number;
  col: number;
  x: number; // left X
  y: number; // top Y
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  color: number;
  scoreValue: number;
  alive: boolean;
  kind: BrickKind;
}

export interface PowerUpDrop {
  id: number;
  type: PowerUpType;
  x: number;
  y: number;
  vy: number;
  radius: number;
  active: boolean;
}

export interface ActiveTimers {
  widePaddleRemaining: number;
  heavyBallRemaining: number;
}

export interface GameState {
  phase: GamePhase;
  paused: boolean;
  width: number;
  height: number;
  levelIndex: number;
  levelName: string;
  totalHandcraftedLevels: number;
  score: number;
  bestScore: number;
  initialBestScore: number;
  newBestAnnounced: boolean;
  lives: number;
  combo: number;
  multiplier: number;
  paddle: Paddle;
  balls: Ball[];
  bricks: Brick[];
  powerUps: PowerUpDrop[];
  timers: ActiveTimers;
  nextEntityId: number;
  levelClearTimer: number;
  mode: GameMode;
  timeRemaining: number;
  activePerks: PerkId[];
  perkChoices: PerkId[];
}

export interface InputState {
  moveDir: -1 | 0 | 1;
  pointerX: number | null;
  launchPressed: boolean;
}

export type GameEvent =
  | { type: 'wall_hit'; wall: 'left' | 'right' | 'top'; x: number; y: number; speed: number }
  | { type: 'paddle_hit'; x: number; y: number; speed: number; ratio: number }
  | {
      type: 'brick_damaged';
      brickId: number;
      x: number;
      y: number;
      color: number;
      hpRemaining: number;
      maxHp: number;
      combo: number;
      speed: number;
    }
  | {
      type: 'brick_destroyed';
      brickId: number;
      x: number;
      y: number;
      width: number;
      height: number;
      color: number;
      maxHp: number;
      kind: BrickKind;
      points: number;
      combo: number;
      multiplier: number;
      speed: number;
    }
  | { type: 'bomb_exploded'; x: number; y: number; destroyedCount: number }
  | { type: 'new_best'; score: number }
  | { type: 'powerup_spawned'; dropId: number; powerUp: PowerUpType; x: number; y: number }
  | { type: 'powerup_collected'; powerUp: PowerUpType; x: number; y: number }
  | { type: 'life_lost'; livesRemaining: number }
  | { type: 'level_cleared'; levelIndex: number; bonus: number }
  | { type: 'game_over'; score: number; bestScore: number; newBest: boolean }
  | { type: 'anti_loop_nudge'; axis: 'horizontal' | 'vertical'; ballId: number }
  | { type: 'ball_launched'; ballId: number }
  | { type: 'perk_choices_ready'; choices: PerkId[] }
  | { type: 'perk_selected'; perkId: PerkId }
  | { type: 'perk_zap'; fromX: number; fromY: number; toX: number; toY: number };

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface StorageReadResult {
  value: number;
  status: 'ok' | 'empty' | 'invalid' | 'unavailable';
  error: string | null;
}

export interface StorageWriteResult {
  ok: boolean;
  error: string | null;
}
