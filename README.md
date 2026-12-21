# Breakout Arcade

**Live Demo:** https://breakout-arcade.pachinko-defense.workers.dev

Modern arcade brick-breaker built with **Phaser 3.90, TypeScript, Vite 7, and Vitest**.

## Highlights

- **Decoupled core engine (`src/game/core/engine.ts`):** collision physics, power-ups, combo scoring, multi-stage levels (`levels.ts`), and local high-score persistence (`storage.ts`).
- **Phaser scene & Web Audio (`src/game/scenes/BreakoutScene.ts`, `src/game/audio/soundEngine.ts`):** crisp visuals, screen shake, particle FX, and synthesized audio.
- **Verified with Vitest:** `25/25` tests passing (`engine.test.ts` + `storage.test.ts`).

## Commands

```bash
npm install
npm test        # Vitest suite
npm run build   # tsc --noEmit && vite build
npm run dev     # Local dev server
```
