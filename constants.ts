

export const MAP_SIZE = 32; // Increased for Room Layout
export const TICK_RATE = 60;
export const FOV = 0.66;
export const ROTATION_SPEED = 3.0;
export const MOVE_SPEED = 5.0; // Base player speed
export const COLLISION_DIST = 0.35; // Distance to keep from walls
export const SLIDE_SPEED_MULTIPLIER = 1.8;
export const WALL_RUN_SPEED_MULTIPLIER = 1.4;
export const RENDER_SCALE = 1; // 1 = Native Resolution (Peak Quality)

export const BASE_ENEMY_SPEED = 1.2; // Reduced from 2.0
export const BASE_ENEMY_HEALTH = 3;
export const BASE_ENEMY_COUNT = 5;

export const MAX_AMMO = 45;
export const RELOAD_TIME = 1.5;
export const FIRE_RATE = 110;
export const ENEMY_ATTACK_COOLDOWN = 1000;

export const SHOTGUN = {
  PELLETS: 8,
  SPREAD: 0.15,
  DAMAGE: 1, // Per pellet
  FIRE_RATE: 800,
  RECOIL: 15.0
};

export const MELEE = {
  COOLDOWN: 500,
  RANGE: 2.0,
  DAMAGE: 5,
  KNOCKBACK: 2.0
};

export const HEADSHOT_MULTIPLIER = 3.0;
export const LEG_SHOT_MULTIPLIER = 0.6;

// --- BOMB & EXPLOSIVES ---
export const MAX_BOMBS = 3;
export const BOMB_GRAVITY = 15.0;
export const BOMB_THROW_FORCE = 8.0;
export const BOMB_THROW_Z = 4.0;
export const EXPLOSION_RADIUS = 3.5;
export const EXPLOSION_DAMAGE = 10;
export const BOMB_DROP_RATE = 5; // Kills required for a drop

// --- PARTICLES ---
export const PARTICLE_LIMIT = 300; // Increased limit thanks to object pooling

// --- ENEMY CLASSES ---
export const ENEMY_CLASSES = {
  TROOPER: { speed: 1.4, hp: 3, range: 1.0, damage: 5, color: '#ef4444' }, // Reduced from 2.0
  GUNNER: { speed: 0.9, hp: 4, range: 6.0, damage: 8, color: '#f59e0b' },  // Reduced from 1.5
  GRENADIER: { speed: 0.7, hp: 5, range: 8.0, damage: 15, color: '#a855f7' } // Reduced from 1.2
};

export const PHYSICS = {
  GRAVITY: 50.0,
  JUMP_FORCE: 12.0,
  WALL_GRAVITY_RATIO: 0.2, 
  WALL_JUMP_FORCE_UP: 10.0,
  WALL_JUMP_FORCE_SIDE: 8.0,
  FRICTION: 0.9,
  RECOIL_RECOVERY: 15.0
};

export const PALETTES = [
  { // Cyber Blue (Level 1)
    WALL: '#0ea5e9',
    WALL_DARK: '#0369a1',
    CEILING: '#050505',
    FLOOR: '#0a0a0a',
    FOG: '#020617'
  },
  { // Industrial Rust (Level 2)
    WALL: '#f97316',
    WALL_DARK: '#c2410c',
    CEILING: '#1a0500',
    FLOOR: '#151010',
    FOG: '#1c1917'
  },
  { // Toxic Green (Level 3)
    WALL: '#84cc16',
    WALL_DARK: '#4d7c0f',
    CEILING: '#051a00',
    FLOOR: '#0a100a',
    FOG: '#022c22'
  },
  { // Neon Purple (Level 4)
    WALL: '#d946ef',
    WALL_DARK: '#a21caf',
    CEILING: '#1a051a',
    FLOOR: '#100a10',
    FOG: '#2e1065'
  }
];

export const COLORS = {
  ENEMY: '#ef4444',
  ENEMY_HIT: '#fca5a5',
  HUD_PRIMARY: '#0ea5e9',
  HUD_DANGER: '#ef4444',
  MUZZLE_FLASH: '#feebc8'
};