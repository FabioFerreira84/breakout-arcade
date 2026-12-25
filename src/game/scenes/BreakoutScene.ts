import Phaser from 'phaser';
import { SoundEngine } from '../audio/soundEngine';
import {
  BALL_INITIAL_SPEED,
  BALL_MAX_SPEED,
  HUD_HEIGHT,
  INITIAL_LIVES,
  PERK_META,
  POWERUP_META,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../core/constants';
import {
  computeLaunchVelocity,
  createInitialState,
  getBallSpeed,
  restartGame,
  selectPerk,
  setPaused,
  stepGame,
  togglePause,
} from '../core/engine';
import { loadBestScore, saveBestScore } from '../core/storage';
import { installErrorTelemetry, trackEvent } from '../core/telemetry';
import type { GameEvent, GameMode, GameState, InputState, PerkId } from '../core/types';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: number;
}

interface TrailPoint {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: number;
}

interface FloatingText {
  text: Phaser.GameObjects.Text;
  life: number;
  maxLife: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: number;
}

interface ZapArc {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  life: number;
  maxLife: number;
}

interface PerkCardUI {
  bg: Phaser.GameObjects.Rectangle;
  keyText: Phaser.GameObjects.Text;
  titleText: Phaser.GameObjects.Text;
  descText: Phaser.GameObjects.Text;
  perkId: PerkId | null;
}

export class BreakoutScene extends Phaser.Scene {
  private state!: GameState;
  private soundEngine = new SoundEngine();

  private bgGraphics!: Phaser.GameObjects.Graphics;
  private worldGraphics!: Phaser.GameObjects.Graphics;
  private fxGraphics!: Phaser.GameObjects.Graphics;

  private hudScore!: Phaser.GameObjects.Text;
  private hudBest!: Phaser.GameObjects.Text;
  private hudStage!: Phaser.GameObjects.Text;
  private hudCombo!: Phaser.GameObjects.Text;
  private hudMute!: Phaser.GameObjects.Text;
  private hudTimers!: Phaser.GameObjects.Text;
  private hudModeClock!: Phaser.GameObjects.Text;
  private modeToggleBtn!: Phaser.GameObjects.Text;
  private overlayTitle!: Phaser.GameObjects.Text;
  private overlaySub!: Phaser.GameObjects.Text;
  private overlayHint!: Phaser.GameObjects.Text;
  private storageNotice!: Phaser.GameObjects.Text;
  private perkCards: PerkCardUI[] = [];

  private powerUpLabels = new Map<number, Phaser.GameObjects.Text>();
  private brickFlashTimers = new Map<number, number>();
  private particles: Particle[] = [];
  private trail: TrailPoint[] = [];
  private shockwaves: Shockwave[] = [];
  private zapArcs: ZapArc[] = [];
  private floatingTexts: FloatingText[] = [];

  private wallFlash = { left: 0, right: 0, top: 0 };
  private hitStopRemaining = 0;
  private paddlePulse = 0;
  private pointerX: number | null = null;
  private lastRawPointerX: number | null = null;
  private launchQueued = false;
  private firstActionSent = false;

  private keyLeft!: Phaser.Input.Keyboard.Key;
  private keyRight!: Phaser.Input.Keyboard.Key;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keySpace!: Phaser.Input.Keyboard.Key;
  private keyR!: Phaser.Input.Keyboard.Key;
  private keyM!: Phaser.Input.Keyboard.Key;
  private keyP!: Phaser.Input.Keyboard.Key;
  private keyEsc!: Phaser.Input.Keyboard.Key;
  private keyT!: Phaser.Input.Keyboard.Key;
  private keyOne!: Phaser.Input.Keyboard.Key;
  private keyTwo!: Phaser.Input.Keyboard.Key;
  private keyThree!: Phaser.Input.Keyboard.Key;
  private onWindowBlur = (): void => {
    this.launchQueued = false;
    if (this.state && this.state.phase === 'playing' && !this.state.paused) {
      setPaused(this.state, true);
    }
  };

  constructor() {
    super('BreakoutScene');
  }

  public create(): void {
    installErrorTelemetry();
    trackEvent('session_start');
    const readResult = loadBestScore();
    this.state = createInitialState(readResult.value, 0);

    this.bgGraphics = this.add.graphics();
    this.worldGraphics = this.add.graphics();
    this.fxGraphics = this.add.graphics();

    this.drawStaticBackground();
    this.createHud(readResult.error);
    this.bindInputs();

    this.renderFrame();
  }

  private drawStaticBackground(): void {
    const g = this.bgGraphics;
    g.clear();

    // Base playfield backdrop
    g.fillStyle(0x0b0e17, 1);
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Subtle arcade grid
    g.lineStyle(1, 0x162033, 0.55);
    for (let x = 0; x <= WORLD_WIDTH; x += 40) {
      g.lineBetween(x, HUD_HEIGHT, x, WORLD_HEIGHT);
    }
    for (let y = HUD_HEIGHT; y <= WORLD_HEIGHT; y += 40) {
      g.lineBetween(0, y, WORLD_WIDTH, y);
    }

    // HUD header bar
    g.fillStyle(0x111827, 0.96);
    g.fillRect(0, 0, WORLD_WIDTH, HUD_HEIGHT);
    g.lineStyle(2, 0x334155, 1);
    g.lineBetween(0, HUD_HEIGHT, WORLD_WIDTH, HUD_HEIGHT);

    // Outer side frame accent
    g.lineStyle(2, 0x1e293b, 0.9);
    g.strokeRect(1, HUD_HEIGHT + 1, WORLD_WIDTH - 2, WORLD_HEIGHT - HUD_HEIGHT - 2);
  }

  private createHud(storageError: string | null): void {
    const baseStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      fontSize: '14px',
      color: '#e2e8f0',
      fontStyle: 'bold',
    };

    this.hudScore = this.add.text(16, 14, 'PONTOS 0', { ...baseStyle, color: '#f8fafc' });
    this.hudBest = this.add.text(155, 14, `RECORDE ${this.state.bestScore}`, { ...baseStyle, color: '#94a3b8' });
    this.hudStage = this.add
      .text(WORLD_WIDTH / 2, 14, '', { ...baseStyle, color: '#38bdf8' })
      .setOrigin(0.5, 0);
    this.hudCombo = this.add
      .text(WORLD_WIDTH - 220, 14, '', { ...baseStyle, color: '#facc15' })
      .setOrigin(0.5, 0);

    this.hudMute = this.add
      .text(WORLD_WIDTH - 16, 14, 'SOM ON', { ...baseStyle, fontSize: '12px', color: '#64748b' })
      .setOrigin(1, 0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        this.toggleMute();
      });

    this.hudTimers = this.add
      .text(WORLD_WIDTH / 2, WORLD_HEIGHT - 16, '', {
        ...baseStyle,
        fontSize: '11px',
        color: '#38bdf8',
      })
      .setOrigin(0.5, 0.5);

    this.hudModeClock = this.add
      .text(WORLD_WIDTH / 2, HUD_HEIGHT + 16, '', {
        ...baseStyle,
        fontSize: '16px',
        color: '#facc15',
        stroke: '#020617',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0.5);

    this.modeToggleBtn = this.add
      .text(WORLD_WIDTH / 2, WORLD_HEIGHT * 0.77, '', {
        ...baseStyle,
        fontSize: '13px',
        color: '#38bdf8',
        backgroundColor: '#0f172a',
        padding: { x: 12, y: 6 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        this.toggleGameMode();
      });

    this.createPerkCards(baseStyle);

    this.overlayTitle = this.add
      .text(WORLD_WIDTH / 2, WORLD_HEIGHT * 0.54, '', {
        ...baseStyle,
        fontSize: '42px',
        color: '#f8fafc',
        stroke: '#020617',
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    this.overlaySub = this.add
      .text(WORLD_WIDTH / 2, WORLD_HEIGHT * 0.62, '', {
        ...baseStyle,
        fontSize: '18px',
        color: '#94a3b8',
      })
      .setOrigin(0.5);

    this.overlayHint = this.add
      .text(WORLD_WIDTH / 2, WORLD_HEIGHT * 0.70, '', {
        ...baseStyle,
        fontSize: '15px',
        color: '#facc15',
      })
      .setOrigin(0.5);

    this.storageNotice = this.add
      .text(16, HUD_HEIGHT + 12, storageError ? `ARMAZENAMENTO DE RECORDE: ${storageError}` : '', {
        ...baseStyle,
        fontSize: '11px',
        color: '#f97316',
      })
      .setAlpha(storageError ? 0.9 : 0);
  }

  private bindInputs(): void {
    const kb = this.input.keyboard!;
    this.keyLeft = kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT);
    this.keyRight = kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT);
    this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.keySpace = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.keyR = kb.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.keyM = kb.addKey(Phaser.Input.Keyboard.KeyCodes.M);
    this.keyP = kb.addKey(Phaser.Input.Keyboard.KeyCodes.P);
    this.keyEsc = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.keyT = kb.addKey(Phaser.Input.Keyboard.KeyCodes.T);
    this.keyOne = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE);
    this.keyTwo = kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO);
    this.keyThree = kb.addKey(Phaser.Input.Keyboard.KeyCodes.THREE);

    window.addEventListener('blur', this.onWindowBlur);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('blur', this.onWindowBlur);
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
      if (currentlyOver.length > 0) return;
      this.soundEngine.unlock();
      if (this.state.paused) {
        setPaused(this.state, false);
        return;
      }
      if (this.state.phase === 'game_over') {
        this.handleRestart();
        return;
      }
      if (this.state.phase === 'perk_select') {
        return;
      }
      this.pointerX = pointer.x;
      this.lastRawPointerX = pointer.x;
      if (this.state.phase === 'ready') {
        this.launchQueued = true;
      }
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.lastRawPointerX === null) {
        this.lastRawPointerX = pointer.x;
        return;
      }
      // Deadzone prevents micro desk vibrations from stealing control from keyboard
      if (Math.abs(pointer.x - this.lastRawPointerX) >= 6 || pointer.isDown) {
        this.lastRawPointerX = pointer.x;
        this.pointerX = pointer.x;
      }
    });
  }

  private createPerkCards(baseStyle: Phaser.Types.GameObjects.Text.TextStyle): void {
    const cardW = 200;
    const cardH = 128;
    const gap = 22;
    const totalW = cardW * 3 + gap * 2;
    const startX = (WORLD_WIDTH - totalW) / 2 + cardW / 2;
    const centerY = WORLD_HEIGHT * 0.56;

    for (let i = 0; i < 3; i++) {
      const cx = startX + i * (cardW + gap);
      const bg = this.add
        .rectangle(cx, centerY, cardW, cardH, 0x0f172a, 0.96)
        .setStrokeStyle(2, 0x38bdf8, 0.95)
        .setInteractive({ useHandCursor: true })
        .setVisible(false);

      const keyText = this.add
        .text(cx, centerY - 38, `[${i + 1}]`, { ...baseStyle, fontSize: '14px', color: '#94a3b8' })
        .setOrigin(0.5)
        .setVisible(false);

      const titleText = this.add
        .text(cx, centerY - 8, '', { ...baseStyle, fontSize: '18px', color: '#f8fafc' })
        .setOrigin(0.5)
        .setVisible(false);

      const descText = this.add
        .text(cx, centerY + 26, '', {
          ...baseStyle,
          fontSize: '12px',
          fontStyle: 'normal',
          color: '#cbd5e1',
          wordWrap: { width: cardW - 24 },
          align: 'center',
        })
        .setOrigin(0.5)
        .setVisible(false);

      const card: PerkCardUI = { bg, keyText, titleText, descText, perkId: null };
      bg.on('pointerover', () => {
        if (this.state.phase === 'perk_select') {
          bg.setFillStyle(0x1e293b, 0.98);
        }
      });
      bg.on('pointerout', () => {
        bg.setFillStyle(0x0f172a, 0.96);
      });
      bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        if (card.perkId) {
          this.handleSelectPerk(card.perkId);
        }
      });

      this.perkCards.push(card);
    }
  }

  private setPerkCardsVisible(visible: boolean): void {
    for (let i = 0; i < this.perkCards.length; i++) {
      const card = this.perkCards[i];
      const choice = visible ? (this.state.perkChoices[i] ?? null) : null;
      card.perkId = choice;
      const show = visible && choice !== null;
      card.bg.setVisible(show);
      card.keyText.setVisible(show);
      card.titleText.setVisible(show);
      card.descText.setVisible(show);

      if (show && choice) {
        const meta = PERK_META[choice];
        const hex = `#${meta.color.toString(16).padStart(6, '0')}`;
        card.bg.setStrokeStyle(2.5, meta.color, 0.95);
        card.titleText.setText(meta.label);
        card.titleText.setColor(hex);
        card.descText.setText(meta.desc);
      }
    }
  }

  private handleSelectPerk(perkId: PerkId): void {
    if (this.state.phase !== 'perk_select') return;
    this.soundEngine.unlock();
    const events: GameEvent[] = [];
    if (selectPerk(this.state, perkId, Math.random, events)) {
      trackEvent('perk_selected', { perkId, level: this.state.levelIndex + 1 });
      this.soundEngine.playPowerUpCollect();
      this.setPerkCardsVisible(false);
      this.pointerX = null;
      this.launchQueued = false;
      this.spawnFloatingText(WORLD_WIDTH / 2, WORLD_HEIGHT * 0.44, `${PERK_META[perkId].label}!`, PERK_META[perkId].color);
    }
  }

  private toggleGameMode(): void {
    if (this.state.phase !== 'ready' && this.state.phase !== 'game_over') return;
    this.soundEngine.unlock();
    const nextMode: GameMode = this.state.mode === 'classic' ? 'time_attack' : 'classic';
    const readResult = loadBestScore(undefined, nextMode);
    this.pointerX = null;
    this.lastRawPointerX = null;
    this.launchQueued = false;
    this.state = createInitialState(readResult.value, 0, Math.random, nextMode);
    this.clearVisualTransientState();
    this.soundEngine.playPaddleHit(0);
  }

  private toggleMute(): void {
    const muted = this.soundEngine.toggleMute();
    this.hudMute.setText(muted ? 'SOM OFF' : 'SOM ON');
    this.hudMute.setColor(muted ? '#ef4444' : '#64748b');
  }

  private handleRestart(): void {
    this.soundEngine.unlock();
    this.pointerX = null;
    this.lastRawPointerX = null;
    this.launchQueued = false;
    this.state = restartGame(this.state);
    this.clearVisualTransientState();
    this.soundEngine.playLaunch();
  }

  private clearVisualTransientState(): void {
    this.particles = [];
    this.trail = [];
    this.shockwaves = [];
    this.zapArcs = [];
    this.wallFlash = { left: 0, right: 0, top: 0 };
    this.brickFlashTimers.clear();
    for (const label of this.powerUpLabels.values()) {
      label.destroy();
    }
    this.powerUpLabels.clear();
    for (const ft of this.floatingTexts) {
      ft.text.destroy();
    }
    this.floatingTexts = [];
    this.hitStopRemaining = 0;
  }

  public update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.05);

    if (Phaser.Input.Keyboard.JustDown(this.keyM)) {
      this.toggleMute();
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyP) || Phaser.Input.Keyboard.JustDown(this.keyEsc)) {
      togglePause(this.state);
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyR) && this.state.phase === 'game_over') {
      this.handleRestart();
    }

    if (
      Phaser.Input.Keyboard.JustDown(this.keyT) &&
      (this.state.phase === 'ready' || this.state.phase === 'game_over')
    ) {
      this.toggleGameMode();
    }

    if (this.state.phase === 'perk_select' && !this.state.paused) {
      if (Phaser.Input.Keyboard.JustDown(this.keyOne) && this.state.perkChoices[0]) {
        this.handleSelectPerk(this.state.perkChoices[0]);
      } else if (Phaser.Input.Keyboard.JustDown(this.keyTwo) && this.state.perkChoices[1]) {
        this.handleSelectPerk(this.state.perkChoices[1]);
      } else if (Phaser.Input.Keyboard.JustDown(this.keyThree) && this.state.perkChoices[2]) {
        this.handleSelectPerk(this.state.perkChoices[2]);
      }
      this.renderFrame();
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keySpace)) {
      this.soundEngine.unlock();
      if (this.state.paused) {
        setPaused(this.state, false);
      } else if (this.state.phase === 'ready') {
        this.launchQueued = true;
      } else if (this.state.phase === 'game_over') {
        this.handleRestart();
      }
    }

    if (this.state.paused) {
      this.renderFrame();
      return;
    }

    // Visual effects keep ticking smoothly during hit-stop
    this.tickEffects(dt);

    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - dt);
      this.renderFrame();
      return;
    }

    const leftDown = this.keyLeft.isDown || this.keyA.isDown;
    const rightDown = this.keyRight.isDown || this.keyD.isDown;
    let moveDir: -1 | 0 | 1 = 0;
    if (leftDown && !rightDown) moveDir = -1;
    if (rightDown && !leftDown) moveDir = 1;

    // Keyboard movement overrides stale pointer coordinate
    if (moveDir !== 0) {
      this.pointerX = null;
    }

    const input: InputState = {
      moveDir,
      pointerX: this.pointerX,
      launchPressed: this.launchQueued,
    };
    this.launchQueued = false;

    const events = stepGame(this.state, input, dt);
    this.handleEvents(events);
    this.recordBallTrails();
    this.renderFrame();
  }

  private handleEvents(events: GameEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'ball_launched':
          this.soundEngine.playLaunch();
          if (!this.firstActionSent) {
            this.firstActionSent = true;
            trackEvent('first_action', { mode: this.state.mode });
          }
          break;
        case 'wall_hit': {
          this.wallFlash[ev.wall] = 1;
          const ratio = (ev.speed - BALL_INITIAL_SPEED) / (BALL_MAX_SPEED - BALL_INITIAL_SPEED);
          this.soundEngine.playWallHit(Math.max(0, Math.min(1, ratio)));
          break;
        }
        case 'paddle_hit':
          this.paddlePulse = 1;
          this.soundEngine.playPaddleHit(ev.ratio);
          break;
        case 'brick_damaged':
          this.brickFlashTimers.set(ev.brickId, 0.095);
          this.soundEngine.playArmoredHit(ev.hpRemaining);
          this.spawnParticles(ev.x, ev.y, 0xffffff, 5, 130);
          if (ev.maxHp >= 3 || ev.combo >= 5) {
            this.hitStopRemaining = Math.max(this.hitStopRemaining, 0.022);
          }
          this.cameras.main.shake(60, 0.0028);
          break;
        case 'brick_destroyed': {
          this.soundEngine.playBrickDestroy(ev.combo);
          this.spawnParticles(ev.x, ev.y, ev.color, 14, 240);
          this.spawnFloatingText(ev.x, ev.y, ev.combo >= 3 ? `+${ev.points} x${ev.multiplier}` : `+${ev.points}`, ev.color);
          const shakeIntensity = Math.min(0.011, 0.0025 + ev.combo * 0.0007 + (ev.maxHp - 1) * 0.0018);
          this.cameras.main.shake(85 + Math.min(ev.combo * 6, 40), shakeIntensity);
          if (ev.maxHp >= 2 || ev.combo >= 4) {
            const stopMs = ev.maxHp >= 3 ? 0.034 : ev.combo >= 6 ? 0.03 : 0.022;
            this.hitStopRemaining = Math.max(this.hitStopRemaining, stopMs);
          }
          break;
        }
        case 'bomb_exploded':
          this.soundEngine.playBombExplode();
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            radius: 10,
            maxRadius: 118,
            alpha: 0.9,
            color: 0xf97316,
          });
          this.spawnParticles(ev.x, ev.y, 0xef4444, 18, 300);
          this.spawnParticles(ev.x, ev.y, 0xfacc15, 10, 220);
          this.cameras.main.shake(175, 0.013);
          this.hitStopRemaining = Math.max(this.hitStopRemaining, 0.036);
          break;
        case 'new_best':
          this.soundEngine.playNewBest();
          this.spawnFloatingText(WORLD_WIDTH / 2, HUD_HEIGHT + 24, 'NOVO RECORDE!', 0xfacc15);
          this.persistBestScoreIfNeeded(true, ev.score);
          break;
        case 'powerup_collected':
          this.soundEngine.playPowerUpCollect();
          this.spawnParticles(ev.x, ev.y, POWERUP_META[ev.powerUp].color, 12, 200);
          this.spawnFloatingText(
            ev.x,
            ev.y - 14,
            ev.powerUp === 'wide_paddle' ? 'LARGA!' : ev.powerUp === 'multiball' ? 'MULTI!' : 'PESADA!',
            POWERUP_META[ev.powerUp].color,
          );
          break;
        case 'life_lost':
          this.soundEngine.playLifeLost();
          this.cameras.main.shake(220, 0.012);
          this.trail = [];
          break;
        case 'level_cleared':
          this.soundEngine.playLevelClear();
          this.spawnFloatingText(WORLD_WIDTH / 2, WORLD_HEIGHT * 0.48, `FASE LIMPA! +${ev.bonus}`, 0xfacc15);
          this.persistBestScoreIfNeeded(this.state.score > this.state.initialBestScore, this.state.bestScore);
          trackEvent('milestone', { level: ev.levelIndex + 1, mode: this.state.mode });
          break;
        case 'game_over':
          this.soundEngine.playGameOver();
          this.persistBestScoreIfNeeded(ev.newBest, ev.bestScore);
          trackEvent('run_end', {
            mode: this.state.mode,
            score: ev.score,
            level: this.state.levelIndex + 1,
            perksCount: this.state.activePerks.length,
          });
          break;
        case 'perk_zap':
          this.zapArcs.push({
            fromX: ev.fromX,
            fromY: ev.fromY,
            toX: ev.toX,
            toY: ev.toY,
            life: 0.16,
            maxLife: 0.16,
          });
          this.spawnParticles(ev.toX, ev.toY, 0x38bdf8, 5, 140);
          break;
        case 'perk_choices_ready':
          this.soundEngine.playNewBest();
          break;
        case 'perk_selected':
        case 'powerup_spawned':
        case 'anti_loop_nudge':
          break;
      }
    }
  }

  private persistBestScoreIfNeeded(newBest: boolean, bestScore: number): void {
    if (!newBest) return;
    const saved = saveBestScore(bestScore, undefined, this.state.mode);
    if (!saved.ok && saved.error) {
      this.storageNotice.setText(`ERRO AO SALVAR: ${saved.error}`);
      this.storageNotice.setAlpha(0.95);
    }
  }

  private spawnParticles(x: number, y: number, color: number, count: number, maxSpeed: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * maxSpeed;
      const maxLife = 0.22 + Math.random() * 0.28;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        size: 3 + Math.random() * 4,
        life: maxLife,
        maxLife,
        color,
      });
    }
  }

  private spawnFloatingText(x: number, y: number, label: string, color: number): void {
    const hex = `#${color.toString(16).padStart(6, '0')}`;
    const text = this.add
      .text(x, y, label, {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: hex,
        stroke: '#020617',
        strokeThickness: 3,
      })
      .setOrigin(0.5);
    this.floatingTexts.push({ text, life: 0.65, maxLife: 0.65 });
  }

  private recordBallTrails(): void {
    if (this.state.phase !== 'playing') return;
    for (const ball of this.state.balls) {
      if (ball.stuckToPaddle) continue;
      const speed = getBallSpeed(ball);
      const speedRatio = Math.max(0, Math.min(1, (speed - BALL_INITIAL_SPEED) / (BALL_MAX_SPEED - BALL_INITIAL_SPEED)));
      this.trail.push({
        x: ball.x,
        y: ball.y,
        radius: ball.radius * (0.72 + speedRatio * 0.3),
        alpha: 0.24 + speedRatio * 0.38,
        color: ball.heavy ? 0xf97316 : 0x38bdf8,
      });
    }
    if (this.trail.length > 72) {
      this.trail.splice(0, this.trail.length - 72);
    }
  }

  private tickEffects(dt: number): void {
    this.paddlePulse = Math.max(0, this.paddlePulse - dt * 5);
    this.wallFlash.left = Math.max(0, this.wallFlash.left - dt * 4.5);
    this.wallFlash.right = Math.max(0, this.wallFlash.right - dt * 4.5);
    this.wallFlash.top = Math.max(0, this.wallFlash.top - dt * 4.5);

    for (const sw of this.shockwaves) {
      sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 11);
      sw.alpha -= dt * 2.8;
    }
    this.shockwaves = this.shockwaves.filter((sw) => sw.alpha > 0.02);

    for (const zap of this.zapArcs) {
      zap.life -= dt;
    }
    this.zapArcs = this.zapArcs.filter((zap) => zap.life > 0);

    for (const [id, remaining] of this.brickFlashTimers.entries()) {
      const next = remaining - dt;
      if (next <= 0) this.brickFlashTimers.delete(id);
      else this.brickFlashTimers.set(id, next);
    }

    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const t of this.trail) {
      t.alpha -= dt * 2.4;
      t.radius *= Math.pow(0.96, dt * 60);
    }
    this.trail = this.trail.filter((t) => t.alpha > 0.02);

    for (const ft of this.floatingTexts) {
      ft.life -= dt;
      ft.text.y -= dt * 42;
      ft.text.setAlpha(Math.max(0, ft.life / ft.maxLife));
      if (ft.life <= 0) ft.text.destroy();
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);
  }

  private renderFrame(): void {
    const g = this.worldGraphics;
    const fx = this.fxGraphics;
    g.clear();
    fx.clear();

    // Wall bounce edge flashes
    if (this.wallFlash.left > 0.02) {
      fx.lineStyle(5, 0x38bdf8, this.wallFlash.left * 0.85);
      fx.lineBetween(2, HUD_HEIGHT, 2, WORLD_HEIGHT);
    }
    if (this.wallFlash.right > 0.02) {
      fx.lineStyle(5, 0x38bdf8, this.wallFlash.right * 0.85);
      fx.lineBetween(WORLD_WIDTH - 2, HUD_HEIGHT, WORLD_WIDTH - 2, WORLD_HEIGHT);
    }
    if (this.wallFlash.top > 0.02) {
      fx.lineStyle(5, 0x38bdf8, this.wallFlash.top * 0.85);
      fx.lineBetween(0, HUD_HEIGHT + 2, WORLD_WIDTH, HUD_HEIGHT + 2);
    }

    // Lives pips in HUD
    const livesRight = WORLD_WIDTH - 88;
    for (let i = 0; i < INITIAL_LIVES; i++) {
      const lx = livesRight - (INITIAL_LIVES - 1 - i) * 16;
      const ly = 23;
      g.fillStyle(i < this.state.lives ? 0xf43f5e : 0x334155, 1);
      g.fillCircle(lx, ly, 5);
    }

    // Bricks
    for (const brick of this.state.bricks) {
      if (!brick.alive) continue;
      const isFlashing = this.brickFlashTimers.has(brick.id);
      const fill = isFlashing ? 0xffffff : brick.color;

      g.fillStyle(fill, 1);
      g.fillRoundedRect(brick.x, brick.y, brick.width, brick.height, 4);

      // Top inner highlight bevel
      if (!isFlashing) {
        g.fillStyle(0xffffff, 0.22);
        g.fillRoundedRect(brick.x + 2, brick.y + 2, brick.width - 4, 5, 2);
      }

      // Bomb brick warning marker
      if (brick.kind === 'bomb' && !isFlashing) {
        const cx = brick.x + brick.width / 2;
        const cy = brick.y + brick.height / 2;
        const pulse = 0.72 + Math.sin(this.time.now * 0.012) * 0.28;
        g.lineStyle(2, 0xfacc15, pulse);
        g.strokeRoundedRect(brick.x + 1, brick.y + 1, brick.width - 2, brick.height - 2, 4);
        g.fillStyle(0xfacc15, pulse);
        g.fillTriangle(cx, cy - 6, cx + 6, cy, cx, cy + 6);
        g.fillTriangle(cx, cy - 6, cx - 6, cy, cx, cy + 6);
        g.fillStyle(0x0b0e17, 0.9);
        g.fillCircle(cx, cy, 2.2);
      }

      // Armored border
      if (brick.maxHp >= 2) {
        g.lineStyle(2, isFlashing ? 0xffffff : brick.hp >= 3 ? 0x94a3b8 : 0x0284c7, 0.9);
        g.strokeRoundedRect(brick.x + 1, brick.y + 1, brick.width - 2, brick.height - 2, 4);
      }

      // Geometric crack lines on damaged multi-hit bricks
      if (brick.maxHp >= 2 && brick.hp < brick.maxHp && !isFlashing) {
        g.lineStyle(2, 0x0b0e17, 0.72);
        const mx = brick.x + brick.width * 0.34;
        const my = brick.y + 2;
        g.beginPath();
        g.moveTo(mx, my);
        g.lineTo(mx + 6, brick.y + brick.height * 0.45);
        g.lineTo(mx - 2, brick.y + brick.height - 3);
        g.strokePath();

        if (brick.hp === 1 && brick.maxHp >= 3) {
          const rx = brick.x + brick.width * 0.7;
          g.beginPath();
          g.moveTo(rx, brick.y + 2);
          g.lineTo(rx - 7, brick.y + brick.height * 0.52);
          g.lineTo(rx + 4, brick.y + brick.height - 2);
          g.strokePath();
        }
      }

      // HP indicator pips for multi-hit bricks
      if (brick.maxHp >= 2 && !isFlashing) {
        const pipGap = 8;
        const startX = brick.x + brick.width / 2 - ((brick.maxHp - 1) * pipGap) / 2;
        for (let i = 0; i < brick.maxHp; i++) {
          g.fillStyle(0x0b0e17, i < brick.hp ? 0.85 : 0.25);
          g.fillCircle(startX + i * pipGap, brick.y + brick.height / 2 + 1, 2.5);
        }
      }
    }

    // Shockwave rings
    for (const sw of this.shockwaves) {
      fx.lineStyle(3, sw.color, Math.max(0, sw.alpha));
      fx.strokeCircle(sw.x, sw.y, sw.radius);
    }

    // Electric perk lightning arcs
    for (const zap of this.zapArcs) {
      const alpha = Math.max(0, zap.life / zap.maxLife);
      fx.lineStyle(3, 0x38bdf8, alpha);
      fx.lineBetween(zap.fromX, zap.fromY, zap.toX, zap.toY);
      fx.lineStyle(1.5, 0xf8fafc, alpha * 0.9);
      fx.lineBetween(zap.fromX, zap.fromY, zap.toX, zap.toY);
    }

    // Ball trails
    for (const t of this.trail) {
      fx.fillStyle(t.color, t.alpha);
      fx.fillCircle(t.x, t.y, Math.max(1.5, t.radius));
    }

    // Power-up drops
    const activeDropIds = new Set<number>();
    for (const drop of this.state.powerUps) {
      activeDropIds.add(drop.id);
      const meta = POWERUP_META[drop.type];
      g.fillStyle(meta.color, 0.95);
      g.fillCircle(drop.x, drop.y, drop.radius);
      g.lineStyle(2, 0xffffff, 0.8);
      g.strokeCircle(drop.x, drop.y, drop.radius);

      let label = this.powerUpLabels.get(drop.id);
      if (!label) {
        label = this.add
          .text(drop.x, drop.y, meta.label, {
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            fontSize: '12px',
            fontStyle: 'bold',
            color: '#020617',
          })
          .setOrigin(0.5);
        this.powerUpLabels.set(drop.id, label);
      }
      label.setPosition(drop.x, drop.y);
    }
    for (const [id, label] of this.powerUpLabels.entries()) {
      if (!activeDropIds.has(id)) {
        label.destroy();
        this.powerUpLabels.delete(id);
      }
    }

    // Paddle
    const p = this.state.paddle;
    const pulseGrow = this.paddlePulse * 3;
    const paddleColor = this.state.timers.widePaddleRemaining > 0 ? 0x38bdf8 : 0xf8fafc;
    g.fillStyle(paddleColor, 1);
    g.fillRoundedRect(
      p.x - p.width / 2 - pulseGrow / 2,
      p.y - pulseGrow / 2,
      p.width + pulseGrow,
      p.height + pulseGrow,
      6,
    );
    g.fillStyle(0x38bdf8, 0.35);
    g.fillRoundedRect(p.x - p.width / 2 + 8, p.y + 3, p.width - 16, 4, 2);

    // Launch aim line during ready phase (matches exact launch trajectory)
    if (this.state.phase === 'ready' && !this.state.paused && this.state.balls.length > 0) {
      const originBall = this.state.balls[0];
      const vel = computeLaunchVelocity(p.x, WORLD_WIDTH);
      const speed = Math.hypot(vel.vx, vel.vy);
      const nx = vel.vx / speed;
      const ny = vel.vy / speed;
      fx.fillStyle(0xfacc15, 0.72);
      for (let i = 1; i <= 7; i++) {
        const dist = 16 + i * 18;
        const r = Math.max(1.4, 3.2 - i * 0.22);
        fx.fillCircle(originBall.x + nx * dist, originBall.y + ny * dist, r);
      }
    }

    // Balls
    for (const ball of this.state.balls) {
      if (ball.heavy) {
        fx.fillStyle(0xf97316, 0.35);
        fx.fillCircle(ball.x, ball.y, ball.radius + 4);
      }
      g.fillStyle(ball.heavy ? 0xf97316 : 0xffffff, 1);
      g.fillCircle(ball.x, ball.y, ball.radius);
      g.fillStyle(0xffffff, 0.8);
      g.fillCircle(ball.x - 2, ball.y - 2, 2.2);
    }

    // Shatter particles
    for (const pt of this.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      fx.fillStyle(pt.color, alpha);
      fx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }

    // Update HUD text
    this.hudScore.setText(`PONTOS ${this.state.score}`);
    this.hudBest.setText(`RECORDE ${this.state.bestScore}`);
    this.hudStage.setText(`FASE ${this.state.levelIndex + 1} · ${this.state.levelName}`);
    this.hudCombo.setText(
      this.state.combo >= 2 ? `COMBO ${this.state.combo} (${this.state.multiplier}x)` : '',
    );

    const activeTimers: string[] = [];
    if (this.state.timers.widePaddleRemaining > 0) {
      activeTimers.push(`LARGA ${this.state.timers.widePaddleRemaining.toFixed(1)}s`);
    }
    if (this.state.timers.heavyBallRemaining > 0) {
      activeTimers.push(`PESADA ${this.state.timers.heavyBallRemaining.toFixed(1)}s`);
    }
    if (this.state.activePerks.length > 0) {
      const counts = new Map<PerkId, number>();
      for (const pId of this.state.activePerks) {
        counts.set(pId, (counts.get(pId) ?? 0) + 1);
      }
      const badgeText = Array.from(counts.entries())
        .map(([id, count]) => (count > 1 ? `${PERK_META[id].shortLabel} x${count}` : PERK_META[id].shortLabel))
        .join(' · ');
      activeTimers.push(badgeText);
    }
    this.hudTimers.setText(activeTimers.join('   ·   '));

    if (this.state.mode === 'time_attack') {
      const secs = Math.ceil(this.state.timeRemaining);
      this.hudModeClock.setText(`${secs}s`);
      this.hudModeClock.setColor(secs <= 15 ? '#f43f5e' : '#facc15');
    } else {
      this.hudModeClock.setText('');
    }

    const showModeToggle = !this.state.paused && (this.state.phase === 'ready' || this.state.phase === 'game_over');
    this.modeToggleBtn.setVisible(showModeToggle);
    if (showModeToggle) {
      const modeLabel = this.state.mode === 'time_attack' ? 'MODO: 90s  [T]' : 'MODO: CLÁSSICO  [T]';
      this.modeToggleBtn.setText(modeLabel);
      this.modeToggleBtn.setColor(this.state.mode === 'time_attack' ? '#facc15' : '#38bdf8');
    }

    const showPerks = !this.state.paused && this.state.phase === 'perk_select';
    this.setPerkCardsVisible(showPerks);

    // Phase overlays
    if (this.state.paused) {
      this.overlayTitle.setText('PAUSADO');
      this.overlaySub.setText('P / ESC OU TOQUE PARA CONTINUAR');
      this.overlayHint.setText('');
    } else if (this.state.phase === 'ready') {
      this.overlayTitle.setText('');
      this.overlaySub.setText('MOUSE/TOQUE OU A/D/SETAS');
      this.overlayHint.setText('CLIQUE OU ESPAÇO PARA LANÇAR');
    } else if (this.state.phase === 'level_clear') {
      this.overlayTitle.setText('FASE LIMPA!');
      this.overlaySub.setText('PREPARANDO PRÓXIMA FASE...');
      this.overlayHint.setText('');
    } else if (this.state.phase === 'perk_select') {
      this.overlayTitle.setY(WORLD_HEIGHT * 0.35);
      this.overlayTitle.setText('ESCOLHA UMA MELHORIA');
      this.overlaySub.setText('');
      this.overlayHint.setY(WORLD_HEIGHT * 0.73);
      this.overlayHint.setText('TECLAS 1 / 2 / 3 OU CLIQUE EM UM CARD');
    } else if (this.state.phase === 'game_over') {
      this.overlayTitle.setY(WORLD_HEIGHT * 0.54);
      this.overlayTitle.setText(
        this.state.mode === 'time_attack' && this.state.timeRemaining <= 0 ? 'TEMPO ESGOTADO' : 'FIM DE JOGO',
      );
      this.overlaySub.setText(`PONTOS ${this.state.score} · RECORDE ${this.state.bestScore}`);
      this.overlayHint.setY(WORLD_HEIGHT * 0.70);
      this.overlayHint.setText('PRESSIONE R OU TOQUE PARA REINICIAR');
    } else {
      this.overlayTitle.setY(WORLD_HEIGHT * 0.54);
      this.overlayTitle.setText('');
      this.overlaySub.setText('');
      this.overlayHint.setY(WORLD_HEIGHT * 0.70);
      this.overlayHint.setText('');
    }
  }
}
