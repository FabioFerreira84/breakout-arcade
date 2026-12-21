import Phaser from 'phaser';
import './style.css';
import { WORLD_HEIGHT, WORLD_WIDTH } from './game/core/constants';
import { BreakoutScene } from './game/scenes/BreakoutScene';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'app',
  width: WORLD_WIDTH,
  height: WORLD_HEIGHT,
  backgroundColor: '#0b0e17',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [BreakoutScene],
};

new Phaser.Game(config);
