

export enum GameState {
  MENU,
  PLAYING,
  PAUSED,
  GAME_OVER,
  VICTORY,
  LEVEL_SELECT
}

export interface Vector2 {
  x: number;
  y: number;
}

export interface Entity {
  x: number;
  y: number;
  type: 'enemy' | 'ammo' | 'health' | 'bomb' | 'shotgun';
  active: boolean;
  health?: number;
  maxHealth?: number;
  lastAttackTime?: number;
  enemyClass?: 'trooper' | 'gunner' | 'grenadier';
  lastHitTime?: number; // For visual feedback (flash/shake)
  lastHitWasCrit?: boolean;
  state?: 'alive' | 'dying' | 'dead';
  deathTimer?: number; // 0 to 1 for animation
}

export interface Projectile {
  x: number;
  y: number;
  z: number; // Vertical height
  vx: number;
  vy: number;
  vz: number;
  active: boolean;
  type: 'player_bomb' | 'enemy_bomb';
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number; // 0.0 to 1.0
  decay: number;
  color: string;
  size: number;
  gravity: number;
  type: 'spark' | 'blood' | 'smoke' | 'debris';
  active: boolean; // For object pooling
}

export interface DamageEvent {
  sourceX: number;
  sourceY: number;
  time: number;
}

export interface PlayerState {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  planeX: number;
  planeY: number;
  health: number;
  ammo: number;
  bombs: number;
  score: number;
  reloading: boolean;
  level: number;
  weapons: {
    rifle: boolean;
    shotgun: boolean;
  };
  activeWeapon: 'rifle' | 'shotgun';
  damageEvents: DamageEvent[];
}

export interface MissionIntel {
  title: string;
  briefing: string;
  objective: string;
}

export interface GameSettings {
  masterVolume: number;
  mouseSensitivity: number;
  movementSpeedMultiplier: number;
  fov: number;
  renderScale: number;
}

export interface SaveData {
  player: PlayerState;
  entities: Entity[];
  timestamp: number;
}