import {
  BRICK_COLORS_HP1,
  BRICK_COLOR_BOMB,
  BRICK_COLOR_HP2,
  BRICK_COLOR_HP3,
  BRICK_COLS,
  BRICK_GAP,
  BRICK_HEIGHT,
  BRICK_OFFSET_TOP,
  BRICK_PADDING_X,
  BRICK_ROWS_MAX,
  BRICK_SCORE_BOMB,
  WORLD_WIDTH,
} from './constants';
import type { Brick, BrickKind } from './types';

export interface LevelDefinition {
  name: string;
  // 0 = empty, 1 = common, 2 = reinforced (2 hits), 3 = armored (3 hits), 9 = bomb brick (3x3 explosion)
  grid: number[][];
}

export const LEVELS: LevelDefinition[] = [
  {
    name: 'IGNITION',
    grid: [
      [0, 1, 1, 1, 2, 2, 1, 1, 1, 0],
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [1, 1, 2, 1, 9, 1, 1, 2, 1, 1],
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    ],
  },
  {
    name: 'BASTION',
    grid: [
      [2, 2, 3, 2, 3, 3, 2, 3, 2, 2],
      [1, 2, 9, 2, 1, 1, 2, 9, 2, 1],
      [1, 1, 2, 1, 2, 2, 1, 2, 1, 1],
      [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 1, 1, 2, 2, 1, 1, 0, 0],
    ],
  },
  {
    name: 'CITADEL',
    grid: [
      [3, 3, 2, 3, 3, 3, 3, 2, 3, 3],
      [3, 9, 2, 2, 3, 3, 2, 2, 9, 3],
      [2, 2, 1, 2, 9, 2, 2, 1, 2, 2],
      [1, 2, 2, 1, 2, 2, 1, 2, 2, 1],
      [1, 1, 1, 2, 1, 1, 2, 1, 1, 1],
      [0, 1, 1, 1, 3, 3, 1, 1, 1, 0],
    ],
  },
];

export function buildProceduralEndlessGrid(levelIndex: number, rng: () => number = Math.random): number[][] {
  const endlessWave = Math.max(1, levelIndex - LEVELS.length + 1);
  const rows = Math.min(BRICK_ROWS_MAX, 5 + (endlessWave >= 3 ? 1 : 0));
  const halfCols = Math.ceil(BRICK_COLS / 2);

  // Smoothly scale armor density with wave number
  const armorChance = Math.min(0.42, 0.14 + endlessWave * 0.05);
  const reinforcedChance = Math.min(0.45, 0.25 + endlessWave * 0.04);
  const emptyChance = Math.max(0.08, 0.22 - endlessWave * 0.02);
  const bombChance = 0.08;

  const grid: number[][] = [];
  let hasBrick = false;

  for (let row = 0; row < rows; row++) {
    const line = new Array<number>(BRICK_COLS).fill(0);
    for (let col = 0; col < halfCols; col++) {
      const r = rng();
      let code = 1;
      if (r < emptyChance) {
        code = 0;
      } else if (r < emptyChance + bombChance && row > 0 && row < rows - 1) {
        code = 9;
      } else if (r < emptyChance + bombChance + armorChance && row < 3) {
        code = 3;
      } else if (r < emptyChance + bombChance + armorChance + reinforcedChance) {
        code = 2;
      } else {
        code = 1;
      }
      line[col] = code;
      line[BRICK_COLS - 1 - col] = code;
      if (code > 0) hasBrick = true;
    }
    grid.push(line);
  }

  // Guarantee at least one brick exists even with pathological RNG
  if (!hasBrick) {
    grid[1][4] = 9;
    grid[1][5] = 2;
    grid[2][4] = 1;
    grid[2][5] = 1;
  }

  return grid;
}

export function buildLevelBricks(
  levelIndex: number,
  startId: number,
  rng: () => number = Math.random,
): { bricks: Brick[]; nextId: number; name: string } {
  if (levelIndex < 0) {
    throw new Error(`Invalid level index: ${levelIndex}`);
  }

  const def = LEVELS[levelIndex];
  const grid = def ? def.grid : buildProceduralEndlessGrid(levelIndex, rng);
  const name = def ? def.name : `ENDLESS ${levelIndex + 1}`;

  const usableWidth = WORLD_WIDTH - BRICK_PADDING_X * 2 - BRICK_GAP * (BRICK_COLS - 1);
  const brickWidth = Math.floor(usableWidth / BRICK_COLS);
  const bricks: Brick[] = [];
  let nextId = startId;

  for (let row = 0; row < grid.length; row++) {
    const line = grid[row];
    for (let col = 0; col < line.length; col++) {
      const code = line[col];
      if (code <= 0) continue;

      const isBomb = code === 9;
      const kind: BrickKind = isBomb ? 'bomb' : 'normal';
      const hp = isBomb ? 1 : code;

      const x = BRICK_PADDING_X + col * (brickWidth + BRICK_GAP);
      const y = BRICK_OFFSET_TOP + row * (BRICK_HEIGHT + BRICK_GAP);
      const color = isBomb
        ? BRICK_COLOR_BOMB
        : hp >= 3
          ? BRICK_COLOR_HP3
          : hp === 2
            ? BRICK_COLOR_HP2
            : BRICK_COLORS_HP1[row % BRICK_COLORS_HP1.length];

      const scoreValue = isBomb ? BRICK_SCORE_BOMB : hp >= 3 ? 250 : hp === 2 ? 150 : 100;

      bricks.push({
        id: nextId++,
        row,
        col,
        x,
        y,
        width: brickWidth,
        height: BRICK_HEIGHT,
        hp,
        maxHp: hp,
        color,
        scoreValue,
        alive: true,
        kind,
      });
    }
  }

  return { bricks, nextId, name };
}
