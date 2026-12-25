import type { PerkId, PowerUpType } from './types';

export const WORLD_WIDTH = 800;
export const WORLD_HEIGHT = 600;
export const HUD_HEIGHT = 48;

export const INITIAL_LIVES = 3;

export const PADDLE_BASE_WIDTH = 112;
export const PADDLE_WIDE_WIDTH = 168;
export const PADDLE_HEIGHT = 16;
export const PADDLE_Y = WORLD_HEIGHT - 44;
export const PADDLE_SPEED = 580;

export const BALL_RADIUS = 8;
export const BALL_MAX_SUBSTEP_DIST = BALL_RADIUS * 0.8;
export const BALL_INITIAL_SPEED = 360;
export const BALL_SPEED_INCREMENT_BRICK = 7;
export const BALL_SPEED_INCREMENT_COMBO = 3;
export const BALL_MAX_SPEED = 660;
export const BALL_MIN_SPEED = 320;
export const BALL_MAX_BOUNCE_ANGLE_DEG = 65;

// Anti-loop protection thresholds
export const ANTI_LOOP_MIN_VY_RATIO = 0.22;
export const ANTI_LOOP_MIN_VX_RATIO = 0.12;
export const ANTI_LOOP_TRIGGER_SECONDS = 0.35;
export const ANTI_LOOP_NUDGE_VY = 120;
export const ANTI_LOOP_NUDGE_VX = 95;

// Brick grid defaults
export const BRICK_ROWS_MAX = 6;
export const BRICK_COLS = 10;
export const BRICK_GAP = 6;
export const BRICK_PADDING_X = 36;
export const BRICK_OFFSET_TOP = HUD_HEIGHT + 34;
export const BRICK_HEIGHT = 24;

// Combo & scoring
export const COMBO_MULTIPLIER_STEP = 3; // every 3 consecutive hits raises multiplier
export const MAX_MULTIPLIER = 8;
export const LEVEL_CLEAR_BONUS_BASE = 500;
export const LEVEL_CLEAR_DELAY_SECONDS = 1.6;

// Power-ups
export const POWERUP_RADIUS = 12;
export const POWERUP_FALL_SPEED = 165;
export const POWERUP_DROP_CHANCE = 0.22;
export const WIDE_PADDLE_DURATION = 10;
export const HEAVY_BALL_DURATION = 7;
export const MULTIBALL_COUNT = 2; // spawns 2 extra balls
export const MAX_ACTIVE_BALLS = 6;
export const MULTIBALL_CAP_BONUS = 250;

export const POWERUP_META: Record<PowerUpType, { label: string; color: number }> = {
  wide_paddle: { label: 'W', color: 0x38bdf8 },
  multiball: { label: 'M', color: 0xfacc15 },
  heavy_ball: { label: 'H', color: 0xf97316 },
};

// High-contrast arcade colors by brick HP / row
export const BRICK_COLORS_HP1 = [0xf43f5e, 0xf97316, 0xfacc15, 0x22c55e, 0x06b6d4, 0x818cf8];
export const BRICK_COLOR_HP2 = 0x38bdf8;
export const BRICK_COLOR_HP3 = 0xe2e8f0;
export const BRICK_COLOR_BOMB = 0xef4444;
export const BRICK_SCORE_BOMB = 200;

export const TIME_ATTACK_DURATION_SECONDS = 90;

export const PERK_IDS: readonly PerkId[] = ['piercing', 'electric', 'magnetic', 'overcharge'];

export const PERK_META: Record<PerkId, { label: string; shortLabel: string; desc: string; color: number }> = {
  piercing: {
    label: 'PERFURANTE',
    shortLabel: 'PERF',
    desc: '+1 dano · atravessa 1 HP',
    color: 0xf97316,
  },
  electric: {
    label: 'ELÉTRICA',
    shortLabel: 'ELETR',
    desc: 'Raio atinge 1 vizinho',
    color: 0x38bdf8,
  },
  magnetic: {
    label: 'MAGNÉTICA',
    shortLabel: 'MAG',
    desc: 'Raquete +18% permanente',
    color: 0x22c55e,
  },
  overcharge: {
    label: 'SOBRECARGA',
    shortLabel: 'PONT',
    desc: 'Pontuação +25% na corrida',
    color: 0xfacc15,
  },
};

export const HIGH_SCORE_STORAGE_KEY = 'breakout_arcade_best_score_v1';
export const HIGH_SCORE_TIME_ATTACK_STORAGE_KEY = 'breakout_arcade_best_score_time_attack_v1';
