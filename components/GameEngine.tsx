

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { GameState, PlayerState, Entity, MissionIntel, GameSettings, SaveData, Projectile, Particle } from '../types';
import { 
  MAP_SIZE, COLORS, ROTATION_SPEED, MOVE_SPEED, COLLISION_DIST,
  SLIDE_SPEED_MULTIPLIER, WALL_RUN_SPEED_MULTIPLIER, 
  PHYSICS, MAX_AMMO, RELOAD_TIME, FIRE_RATE, ENEMY_ATTACK_COOLDOWN,
  BASE_ENEMY_COUNT, BASE_ENEMY_HEALTH, BASE_ENEMY_SPEED, PALETTES,
  HEADSHOT_MULTIPLIER, LEG_SHOT_MULTIPLIER,
  MAX_BOMBS, BOMB_GRAVITY, BOMB_THROW_FORCE, BOMB_THROW_Z, EXPLOSION_RADIUS, EXPLOSION_DAMAGE, BOMB_DROP_RATE,
  ENEMY_CLASSES, PARTICLE_LIMIT, SHOTGUN, MELEE
} from '../constants';
import { audioService } from '../services/audioService';

interface GameEngineProps {
  gameState: GameState;
  setGameState: (state: GameState) => void;
  playerStats: PlayerState;
  setPlayerStats: (stats: PlayerState) => void;
  setMissionIntel: (intel: MissionIntel | null) => void;
  missionIntel: MissionIntel | null;
  setEnemiesRemaining: (count: number) => void;
  enemiesRemaining: number;
  settings: GameSettings;
  onLevelComplete: () => void;
}

// Texture configurations
const TEX_WIDTH = 64;
const TEX_HEIGHT = 64;

// Reusable Sprite Render Object to avoid GC
interface RenderSprite {
  type: string;
  data: any;
  dist: number;
  transformY: number;
  screenX: number;
  z: number;
}

// Inline Interface for Explosion Pooling
interface Explosion {
    x: number;
    y: number;
    z: number;
    timer: number;
    active: boolean;
}

const GameEngineComponent: React.FC<GameEngineProps> = ({ 
  gameState, 
  setGameState, 
  playerStats,
  setPlayerStats, 
  setMissionIntel,
  setEnemiesRemaining,
  enemiesRemaining,
  settings,
  onLevelComplete
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // Game Logic Refs
  const player = useRef<PlayerState>({...playerStats});
  
  // Flag to bypass initLevel when loading a save
  const isLoadingSave = useRef(false);

  const keys = useRef<{ [key: string]: boolean }>({});
  const lastTime = useRef<number>(0);
  const entities = useRef<Entity[]>([]);
  
  // --- OBJECT POOLING ---
  const particlePool = useRef<Particle[]>([]);
  const spritePool = useRef<RenderSprite[]>([]);
  const projectilePool = useRef<Projectile[]>([]);
  const explosionPool = useRef<Explosion[]>([]);
  
  // Initialize Pools
  useEffect(() => {
    // Fill particle pool
    if (particlePool.current.length === 0) {
      for (let i = 0; i < PARTICLE_LIMIT; i++) {
        particlePool.current.push({
          x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
          life: 0, decay: 0, color: '#fff', size: 0, gravity: 0,
          type: 'spark', active: false
        });
      }
    }
    // Fill sprite pool (max estimated entities)
    if (spritePool.current.length === 0) {
        const MAX_SPRITES = PARTICLE_LIMIT + 100; 
        for (let i = 0; i < MAX_SPRITES; i++) {
            spritePool.current.push({
                type: '', data: null, dist: 0, transformY: 0, screenX: 0, z: 0
            });
        }
    }
    // Fill projectile pool
    if (projectilePool.current.length === 0) {
        for(let i=0; i<50; i++) {
            projectilePool.current.push({ x:0, y:0, z:0, vx:0, vy:0, vz:0, active: false, type: 'player_bomb' });
        }
    }
    // Fill explosion pool
    if (explosionPool.current.length === 0) {
         for(let i=0; i<20; i++) {
             explosionPool.current.push({ x:0, y:0, z:0, timer:0, active: false });
         }
    }
  }, []);

  const killsSinceDrop = useRef(0); 

  const mapData = useRef<number[][]>([]);
  const currentPalette = useRef(PALETTES[0]);

  const forceUiUpdate = useRef(false);
  const uiSyncAccumulator = useRef(0);
  
  // Level State
  const levelUpdateTriggered = useRef(false);
  const isLevelTransitioning = useRef(false);

  // Movement State
  const isSliding = useRef(false);
  const slideTimer = useRef(0);
  const isJumping = useRef(false);
  const verticalPos = useRef(0); 
  const verticalVelocity = useRef(0);
  const isWallRunning = useRef(false);
  const wallRunSide = useRef<number>(0); 
  
  // Camera State
  const pitch = useRef(0); 

  // Gunplay State (PHYSICS BASED)
  const weaponOffset = useRef({ x: 0, y: 0 });
  const bobTime = useRef(0); 
  const recoilIntensity = useRef(0);
  const muzzleFlash = useRef(0);
  
  // Spring Physics for Weapon Recoil
  const weaponSpringPos = useRef(0);
  const weaponSpringVel = useRef(0);

  const hitFlash = useRef(0); 
  const hitMarker = useRef(0); // Subtle crosshair indicator
  const lastShotTime = useRef(0);
  const reloadTimer = useRef(0);
  const mouseLeft = useRef(false);
  const footstepTimer = useRef(0);
  
  // Melee State
  const meleeAnim = useRef(0); // 0 to 1
  const lastMeleeTime = useRef(0);
  
  // Input State
  const isLocked = useRef(false);
  const [showClickToEngage, setShowClickToEngage] = useState(false);

  // UI / Notification State
  const notification = useRef<{ text: string, alpha: number } | null>(null);

  // Asset Refs
  const wallTextures = useRef<HTMLCanvasElement[]>([]);
  const wallTexturesFlipped = useRef<HTMLCanvasElement[]>([]); // PRE-CALCULATED INVERTED TEXTURES
  const floorTexture = useRef<Uint32Array | null>(null); // Raw pixel data for floor
  const enemyTexture = useRef<HTMLCanvasElement | null>(null);
  const enemyGunnerTexture = useRef<HTMLCanvasElement | null>(null);
  const enemyGrenadierTexture = useRef<HTMLCanvasElement | null>(null);
  const enemyHitTexture = useRef<HTMLCanvasElement | null>(null); 
  const enemyCritTexture = useRef<HTMLCanvasElement | null>(null);
  const skyTexture = useRef<HTMLCanvasElement | null>(null);
  const floorGridTexture = useRef<HTMLCanvasElement | null>(null);
  const muzzleFlashTexture = useRef<HTMLCanvasElement | null>(null);
  
  // Performance Buffers
  const zBufferRef = useRef<Float32Array | null>(null);
  const floorBufferCanvas = useRef<HTMLCanvasElement | null>(null);
  const floorImageData = useRef<ImageData | null>(null);
  const floorUint32View = useRef<Uint32Array | null>(null); // Cache the view
  
  // Light cache
  const lightSourcesCache = useRef<{x: number, y: number, intensity: number}[]>([]);
  // Fill Light Source Pool
  useEffect(() => {
      if (lightSourcesCache.current.length === 0) {
          for(let i=0; i<50; i++) lightSourcesCache.current.push({ x:0, y:0, intensity:0 });
      }
  }, []);

  // Update FOV dynamically
  useEffect(() => {
      // Calculate current plane length
      const currentPlaneLen = Math.sqrt(player.current.planeX ** 2 + player.current.planeY ** 2);
      if (currentPlaneLen > 0) {
          // Scale to match new FOV setting
          const scale = settings.fov / currentPlaneLen;
          player.current.planeX *= scale;
          player.current.planeY *= scale;
      }
  }, [settings.fov]);

  // --- MAP GENERATION (ROOMS) ---
  const generateMap = useCallback((level: number) => {
    const size = MAP_SIZE;
    // 1 = Wall, 0 = Empty
    const newMap: number[][] = Array(size).fill(1).map(() => Array(size).fill(1));
    
    interface Room { x: number; y: number; w: number; h: number; }
    const rooms: Room[] = [];
    
    // Create Start Room
    const startRoom = { x: 2, y: 2, w: 5, h: 5 };
    rooms.push(startRoom);
    
    // Attempt to add more rooms
    const attempts = 30 + level * 2;
    for (let i = 0; i < attempts; i++) {
        const w = Math.floor(Math.random() * 4) + 4; // 4 to 7
        const h = Math.floor(Math.random() * 4) + 4;
        const x = Math.floor(Math.random() * (size - w - 2)) + 1;
        const y = Math.floor(Math.random() * (size - h - 2)) + 1;
        
        const newRoom = { x, y, w, h };
        
        // Check overlap with padding
        let overlap = false;
        for (const r of rooms) {
            if (x < r.x + r.w + 1 && x + w + 1 > r.x &&
                y < r.y + r.h + 1 && y + h + 1 > r.y) {
                overlap = true;
                break;
            }
        }
        
        if (!overlap) {
            rooms.push(newRoom);
        }
    }
    
    // Carve Rooms
    rooms.forEach(r => {
        for (let ix = r.x; ix < r.x + r.w; ix++) {
            for (let iy = r.y; iy < r.y + r.h; iy++) {
                newMap[ix][iy] = 0;
            }
        }
    });
    
    // Connect Rooms (Corridors)
    for (let i = 1; i < rooms.length; i++) {
        const r1 = rooms[i-1];
        const r2 = rooms[i];
        
        // Center points
        const c1 = { x: Math.floor(r1.x + r1.w/2), y: Math.floor(r1.y + r1.h/2) };
        const c2 = { x: Math.floor(r2.x + r2.w/2), y: Math.floor(r2.y + r2.h/2) };
        
        // Horizontal Corridor
        const startX = Math.min(c1.x, c2.x);
        const endX = Math.max(c1.x, c2.x);
        for (let x = startX; x <= endX; x++) {
            newMap[x][c1.y] = 0;
            if (Math.random() > 0.8) newMap[x][c1.y+1] = 0; // Widen occasionally
        }
        
        // Vertical Corridor
        const startY = Math.min(c1.y, c2.y);
        const endY = Math.max(c1.y, c2.y);
        for (let y = startY; y <= endY; y++) {
            newMap[c2.x][y] = 0;
            if (Math.random() > 0.8) newMap[c2.x+1][y] = 0; // Widen
        }
    }

    // Ensure spawn is safe
    for(let x=2; x<7; x++) {
        for(let y=2; y<7; y++) {
            newMap[x][y] = 0;
        }
    }

    mapData.current = newMap;
    currentPalette.current = PALETTES[(level - 1) % PALETTES.length];
    wallTextures.current = []; 
    wallTexturesFlipped.current = [];
    floorTexture.current = null;
  }, []);

  // --- ASSET GENERATION ---
  const generateAssets = useCallback(() => {
    const palette = currentPalette.current;

    const drawNoise = (ctx: CanvasRenderingContext2D, width: number, height: number, density: number = 0.5) => {
        for(let i=0; i<width*height*density; i++) {
            ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.1)';
            ctx.fillRect(Math.random()*width, Math.random()*height, 1, 1);
        }
    };

    // 1. Wall Textures (Detailed Facility Walls)
    if (wallTextures.current.length === 0) {
        const textures: HTMLCanvasElement[] = [];
        const flippedTextures: HTMLCanvasElement[] = [];

        for(let t=0; t<3; t++) {
            const c = document.createElement('canvas');
            c.width = TEX_WIDTH;
            c.height = TEX_HEIGHT;
            const wCtx = c.getContext('2d');
            if (wCtx) {
                // Base
                wCtx.fillStyle = '#171717';
                wCtx.fillRect(0, 0, TEX_WIDTH, TEX_HEIGHT);
                
                if (t === 0) { 
                    // Type 0: Heavy Industrial (Pipes & Panels)
                    // Panel Base
                    wCtx.fillStyle = '#2a2a2a';
                    wCtx.fillRect(2, 2, TEX_WIDTH-4, TEX_HEIGHT-4);
                    
                    // Vertical Pipe
                    const pipeX = 16;
                    const pipeW = 8;
                    const grd = wCtx.createLinearGradient(pipeX, 0, pipeX+pipeW, 0);
                    grd.addColorStop(0, '#111'); grd.addColorStop(0.5, '#666'); grd.addColorStop(1, '#111');
                    wCtx.fillStyle = grd;
                    wCtx.fillRect(pipeX, 0, pipeW, TEX_HEIGHT);
                    
                    // Horizontal Band
                    wCtx.fillStyle = '#111';
                    wCtx.fillRect(0, 32, TEX_WIDTH, 4);
                    
                    // Detail
                    wCtx.fillStyle = palette.WALL; 
                    wCtx.fillRect(TEX_WIDTH-12, 10, 8, 8);
                    wCtx.fillRect(TEX_WIDTH-12, 46, 8, 8);
                    
                    // Grunge
                    drawNoise(wCtx, TEX_WIDTH, TEX_HEIGHT, 0.4);
                    
                    // Border
                    wCtx.strokeStyle = '#000'; wCtx.lineWidth = 2;
                    wCtx.strokeRect(0,0,TEX_WIDTH, TEX_HEIGHT);

                } else if (t === 1) { 
                    // Type 1: Tech Data Terminal (Screen)
                    wCtx.fillStyle = '#0f0f0f';
                    wCtx.fillRect(0,0,TEX_WIDTH, TEX_HEIGHT);
                    
                    // Screen Frame
                    wCtx.fillStyle = '#222';
                    wCtx.fillRect(8, 10, 48, 24);
                    
                    // Screen Content (Glowing)
                    wCtx.fillStyle = palette.WALL;
                    wCtx.shadowColor = palette.WALL; wCtx.shadowBlur = 8;
                    wCtx.fillRect(10, 12, 44, 20);
                    wCtx.shadowBlur = 0;
                    
                    // Text Lines on Screen
                    wCtx.fillStyle = 'rgba(0,0,0,0.5)';
                    wCtx.fillRect(12, 16, 30, 2);
                    wCtx.fillRect(12, 22, 20, 2);
                    wCtx.fillRect(12, 28, 35, 2);
                    
                    // Lower Server Racks
                    wCtx.fillStyle = '#1a1a1a';
                    wCtx.fillRect(8, 40, 48, 20);
                    // Blinking Lights
                    for(let i=0; i<3; i++) {
                        wCtx.fillStyle = Math.random()>0.5 ? '#22c55e' : '#15803d';
                        wCtx.fillRect(12 + i*6, 44, 2, 2);
                        wCtx.fillStyle = Math.random()>0.5 ? '#ef4444' : '#b91c1c';
                        wCtx.fillRect(12 + i*6, 50, 2, 2);
                    }

                } else if (t === 2) { 
                    // Type 2: Reinforced Hazard Wall
                    wCtx.fillStyle = '#333';
                    wCtx.fillRect(0,0,TEX_WIDTH, TEX_HEIGHT);
                    
                    // Caution Area
                    wCtx.fillStyle = '#eab308'; 
                    wCtx.fillRect(8, 8, TEX_WIDTH-16, TEX_HEIGHT-16);
                    
                    // Stripes
                    wCtx.fillStyle = '#111';
                    wCtx.beginPath();
                    for(let i=-TEX_WIDTH; i<TEX_WIDTH*2; i+=16) {
                        wCtx.moveTo(i, 8);
                        wCtx.lineTo(i+8, 8);
                        wCtx.lineTo(i-8, TEX_HEIGHT-8);
                        wCtx.lineTo(i-16, TEX_HEIGHT-8);
                        wCtx.fill();
                    }
                    
                    // Heavy Frame
                    const frameG = wCtx.createLinearGradient(0,0,TEX_WIDTH, TEX_HEIGHT);
                    frameG.addColorStop(0, '#555'); frameG.addColorStop(1, '#222');
                    wCtx.lineWidth = 8;
                    wCtx.strokeStyle = frameG;
                    wCtx.strokeRect(0,0,TEX_WIDTH, TEX_HEIGHT);
                    
                    // Rivets
                    wCtx.fillStyle = '#111';
                    wCtx.fillRect(2, 2, 4, 4); wCtx.fillRect(TEX_WIDTH-6, 2, 4, 4);
                    wCtx.fillRect(2, TEX_HEIGHT-6, 4, 4); wCtx.fillRect(TEX_WIDTH-6, TEX_HEIGHT-6, 4, 4);
                    
                    drawNoise(wCtx, TEX_WIDTH, TEX_HEIGHT, 0.6);
                }
            }
            textures.push(c);

            const f = document.createElement('canvas');
            f.width = TEX_WIDTH;
            f.height = TEX_HEIGHT;
            const fCtx = f.getContext('2d');
            if (fCtx) {
                fCtx.translate(0, TEX_HEIGHT);
                fCtx.scale(1, -1);
                fCtx.globalAlpha = 0.25; 
                fCtx.drawImage(c, 0, 0);
            }
            flippedTextures.push(f);
        }
        wallTextures.current = textures;
        wallTexturesFlipped.current = flippedTextures;
    }

    // 1.5 Floor Texture (Seamless Metal Grate)
    if (!floorTexture.current) {
        const c = document.createElement('canvas');
        c.width = TEX_WIDTH;
        c.height = TEX_HEIGHT;
        const ctx = c.getContext('2d');
        if (ctx) {
            // Dark base
            ctx.fillStyle = '#111';
            ctx.fillRect(0, 0, TEX_WIDTH, TEX_HEIGHT);
            
            // Inner plate (darker)
            ctx.fillStyle = '#171717';
            ctx.fillRect(2, 2, TEX_WIDTH-4, TEX_HEIGHT-4);
            
            // Seamless Grid Borders
            ctx.fillStyle = '#262626';
            ctx.fillRect(0, 0, TEX_WIDTH, 2); // Top
            ctx.fillRect(0, 0, 2, TEX_HEIGHT); // Left

            // Grate holes
            ctx.fillStyle = '#050505';
            for(let y=4; y<TEX_HEIGHT; y+=4) {
                 for(let x=4; x<TEX_WIDTH; x+=4) {
                      if (x < TEX_WIDTH-2 && y < TEX_HEIGHT-2) {
                          if ((x+y)%8 === 0) ctx.fillRect(x, y, 2, 2);
                      }
                 }
            }
            
            for(let i=0; i<100; i++) {
                ctx.fillStyle = Math.random()>0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.2)';
                const nx = 4 + Math.random() * (TEX_WIDTH-8);
                const ny = 4 + Math.random() * (TEX_HEIGHT-8);
                ctx.fillRect(nx, ny, 1, 1);
            }

            const imageData = ctx.getImageData(0, 0, TEX_WIDTH, TEX_HEIGHT);
            floorTexture.current = new Uint32Array(imageData.data.buffer);
        }
    }

    // 2. Enemy Texture & Hit Texture (IMPROVED VISUALS)
    if (!enemyTexture.current) {
        const enemyC = document.createElement('canvas');
        enemyC.width = 128;
        enemyC.height = 128;
        const eCtx = enemyC.getContext('2d');
        if (eCtx) {
            eCtx.clearRect(0, 0, 128, 128);
            
            const drawSymmetric = (fn: (ctx: CanvasRenderingContext2D) => void) => {
                eCtx.save(); fn(eCtx); eCtx.restore();
                eCtx.save(); eCtx.translate(128, 0); eCtx.scale(-1, 1); fn(eCtx); eCtx.restore();
            };

            // Legs
            eCtx.fillStyle = '#171717';
            drawSymmetric((ctx) => {
                ctx.beginPath(); 
                ctx.moveTo(44, 75); ctx.lineTo(62, 75); 
                ctx.lineTo(60, 115); ctx.lineTo(40, 125); 
                ctx.lineTo(38, 85); ctx.fill();
                ctx.fillStyle = '#262626'; ctx.fillRect(43, 90, 16, 12);
            });

            // Torso
            eCtx.fillStyle = '#262626';
            eCtx.beginPath(); eCtx.moveTo(35, 35); eCtx.lineTo(93, 35); eCtx.lineTo(85, 80); eCtx.lineTo(43, 80); eCtx.fill();
            eCtx.fillStyle = '#0f0f0f'; eCtx.fillRect(54, 45, 20, 15);
            eCtx.fillStyle = '#333'; eCtx.fillRect(56, 47, 16, 11);

            // Arms
            eCtx.fillStyle = '#202020';
            drawSymmetric((ctx) => {
                ctx.beginPath(); ctx.moveTo(25, 35); ctx.lineTo(45, 30); ctx.lineTo(48, 60); ctx.lineTo(25, 55); ctx.fill();
                ctx.fillStyle = '#333';
                ctx.beginPath(); ctx.moveTo(22, 32); ctx.lineTo(48, 28); ctx.lineTo(48, 45); ctx.lineTo(25, 48); ctx.fill();
                ctx.strokeStyle = '#555'; ctx.lineWidth = 1; ctx.stroke();
            });

            // Helmet
            eCtx.fillStyle = '#171717';
            eCtx.beginPath(); eCtx.arc(64, 25, 16, Math.PI, 0); eCtx.lineTo(80, 42); eCtx.lineTo(48, 42); eCtx.fill();
            eCtx.fillStyle = '#262626'; eCtx.fillRect(49, 32, 30, 10);

            // Visor
            eCtx.shadowBlur = 10; eCtx.shadowColor = COLORS.ENEMY; eCtx.fillStyle = COLORS.ENEMY;
            eCtx.fillRect(52, 24, 24, 4); 
            eCtx.fillRect(62, 24, 4, 12);
            eCtx.shadowBlur = 0;

            // Weapon
            eCtx.fillStyle = '#0a0a0a';
            eCtx.fillRect(20, 60, 88, 14);
            eCtx.fillStyle = '#333'; eCtx.fillRect(20, 62, 20, 10);
            eCtx.fillStyle = '#111'; eCtx.fillRect(40, 68, 10, 10);
        }
        enemyTexture.current = enemyC;

        // Hit Texture (White Silhouette)
        const hitC = document.createElement('canvas');
        hitC.width = 128; hitC.height = 128;
        const hCtx = hitC.getContext('2d');
        if (hCtx) {
            hCtx.drawImage(enemyC, 0, 0);
            hCtx.globalCompositeOperation = 'source-in';
            hCtx.fillStyle = '#ffffff';
            hCtx.fillRect(0, 0, 128, 128);
        }
        enemyHitTexture.current = hitC;

        // Crit Texture (Gold Silhouette)
        const critC = document.createElement('canvas');
        critC.width = 128; critC.height = 128;
        const cCtx = critC.getContext('2d');
        if (cCtx) {
            cCtx.drawImage(enemyC, 0, 0);
            cCtx.globalCompositeOperation = 'source-in';
            cCtx.fillStyle = '#fbbf24'; // Amber/Gold
            cCtx.fillRect(0, 0, 128, 128);
        }
        enemyCritTexture.current = critC;

        // Class Textures
        const createTinted = (base: HTMLCanvasElement, color: string) => {
             const tC = document.createElement('canvas');
             tC.width = 128; tC.height = 128;
             const ctx = tC.getContext('2d');
             if(ctx) {
                 ctx.drawImage(base, 0, 0);
                 ctx.globalCompositeOperation = 'source-atop';
                 ctx.fillStyle = color;
                 ctx.fillRect(0, 0, 128, 128);
                 ctx.globalCompositeOperation = 'source-over';
             }
             return tC;
        };

        enemyGunnerTexture.current = createTinted(enemyC, 'rgba(245, 158, 11, 0.4)');
        enemyGrenadierTexture.current = createTinted(enemyC, 'rgba(168, 85, 247, 0.4)');
    }

    // 3. Sky Texture
    if (!skyTexture.current) {
        const skyC = document.createElement('canvas');
        skyC.width = 512;
        skyC.height = 256;
        const sCtx = skyC.getContext('2d');
        if (sCtx) {
            const grad = sCtx.createLinearGradient(0, 0, 0, 256);
            grad.addColorStop(0, palette.FOG || '#020617'); grad.addColorStop(1, '#000');
            sCtx.fillStyle = grad; sCtx.fillRect(0, 0, 512, 256);
            sCtx.fillStyle = '#fff';
            for(let i=0; i<150; i++) { sCtx.globalAlpha = Math.random() * 0.8; sCtx.fillRect(Math.random()*512, Math.random()*150, 1, 1); }
            sCtx.globalAlpha = 1;
        }
        skyTexture.current = skyC;
    }

    // 5. Muzzle Flash Texture
    if (!muzzleFlashTexture.current) {
        const mfc = document.createElement('canvas');
        mfc.width = 128; mfc.height = 128;
        const mCtx = mfc.getContext('2d');
        if (mCtx) {
            const cx = 64, cy = 64;
            mCtx.fillStyle = '#fffbeb';
            for(let i=0; i<16; i++) {
                const angle = (i / 16) * Math.PI * 2;
                const len = 40 + Math.random() * 24;
                mCtx.beginPath();
                mCtx.moveTo(cx, cy);
                mCtx.lineTo(cx + Math.cos(angle - 0.1) * 10, cy + Math.sin(angle - 0.1) * 10);
                mCtx.lineTo(cx + Math.cos(angle) * len, cy + Math.sin(angle) * len);
                mCtx.lineTo(cx + Math.cos(angle + 0.1) * 10, cy + Math.sin(angle + 0.1) * 10);
                mCtx.fill();
            }
            const grd = mCtx.createRadialGradient(cx, cy, 10, cx, cy, 60);
            grd.addColorStop(0, 'rgba(255, 200, 50, 0.9)');
            grd.addColorStop(1, 'rgba(255, 100, 0, 0)');
            mCtx.fillStyle = grd;
            mCtx.fillRect(0,0,128,128);
        }
        muzzleFlashTexture.current = mfc;
    }

  }, []);

  const spawnParticles = (x: number, y: number, z: number, count: number, type: 'spark'|'blood'|'smoke'|'debris', color: string) => {
      const pool = particlePool.current;
      let spawned = 0;
      for(let i=0; i<pool.length; i++) {
          if (spawned >= count) break;
          const p = pool[i];
          if (!p.active) {
              const angle = Math.random() * Math.PI * 2;
              const speed = Math.random() * (type === 'spark' ? 8 : (type === 'debris' ? 6 : 4));
              const life = type === 'smoke' ? 1.0 + Math.random() : 0.5 + Math.random() * 0.5;

              p.active = true;
              p.x = x; p.y = y; p.z = z;
              p.vx = Math.cos(angle) * speed;
              p.vy = Math.sin(angle) * speed;
              p.vz = (Math.random() - 0.5) * (type === 'smoke' ? 2 : 8);
              p.life = life;
              p.decay = 1 / life;
              p.color = color;
              p.size = type === 'smoke' ? 20 : (type === 'debris' ? 4 + Math.random()*4 : 3);
              p.gravity = type === 'spark' || type === 'debris' ? 15.0 : (type === 'blood' ? 5.0 : -2.0);
              p.type = type;
              spawned++;
          }
      }
  };

  const spawnProjectile = (x: number, y: number, z: number, vx: number, vy: number, vz: number, type: 'player_bomb' | 'enemy_bomb') => {
      const pool = projectilePool.current;
      for(let i=0; i<pool.length; i++) {
          if (!pool[i].active) {
              const p = pool[i];
              p.x = x; p.y = y; p.z = z;
              p.vx = vx; p.vy = vy; p.vz = vz;
              p.type = type;
              p.active = true;
              return;
          }
      }
  };

  const spawnExplosion = (x: number, y: number, z: number) => {
      const pool = explosionPool.current;
      for(let i=0; i<pool.length; i++) {
          if(!pool[i].active) {
              const e = pool[i];
              e.x = x; e.y = y; e.z = z;
              e.timer = 1.0;
              e.active = true;
              return;
          }
      }
  };

  const initLevel = useCallback(() => {
    isLevelTransitioning.current = false;
    levelUpdateTriggered.current = false;
    generateMap(player.current.level);
    generateAssets();

    const newEntities: Entity[] = [];
    const level = player.current.level;
    const enemyCount = BASE_ENEMY_COUNT + Math.floor(level * 1.5);
    
    // Spawn player in safe start room (2,2) to (7,7)
    player.current.x = 4.5;
    player.current.y = 4.5;
    player.current.dirX = -1;
    player.current.dirY = 0;
    // Set initial plane based on direction and FOV setting
    player.current.planeX = 0;
    player.current.planeY = settings.fov; 
    player.current.damageEvents = [];
    
    pitch.current = 0; 
    killsSinceDrop.current = 0;
    
    // Clear pools
    particlePool.current.forEach(p => p.active = false);
    projectilePool.current.forEach(p => p.active = false);
    explosionPool.current.forEach(e => e.active = false);

    for(let i=0; i<enemyCount; i++) {
      let ex = 0, ey = 0, dist = 0, valid = false, attempts = 0;
      while(!valid && attempts < 100) {
        ex = Math.floor(Math.random() * (MAP_SIZE - 2)) + 1;
        ey = Math.floor(Math.random() * (MAP_SIZE - 2)) + 1;
        dist = Math.sqrt((ex - 4.5)**2 + (ey - 4.5)**2);
        // Ensure spawn is far and empty
        if (mapData.current[ex][ey] === 0 && dist > 10) valid = true;
        attempts++;
      }
      if (valid) {
        let eClass: 'trooper' | 'gunner' | 'grenadier' = 'trooper';
        const rand = Math.random();
        if (level >= 4 && rand > 0.8) eClass = 'grenadier';
        else if (level >= 2 && rand > 0.6) eClass = 'gunner';
        const stats = eClass === 'trooper' ? ENEMY_CLASSES.TROOPER : (eClass === 'gunner' ? ENEMY_CLASSES.GUNNER : ENEMY_CLASSES.GRENADIER);
        newEntities.push({
            x: ex + 0.5, y: ey + 0.5, type: 'enemy', active: true,
            health: stats.hp + Math.floor(level * 0.5), 
            maxHealth: stats.hp + Math.floor(level * 0.5),
            lastAttackTime: 0, enemyClass: eClass, lastHitTime: 0, state: 'alive'
        });
      }
    }
    for(let i=0; i<4; i++) {
      let hx = 0, hy = 0, valid = false;
      while(!valid) {
        hx = Math.floor(Math.random() * (MAP_SIZE - 2)) + 1;
        hy = Math.floor(Math.random() * (MAP_SIZE - 2)) + 1;
        if (mapData.current[hx][hy] === 0) valid = true;
      }
      if (i === 0 && Math.random() > 0.5) newEntities.push({ x: hx + 0.5, y: hy + 0.5, type: 'shotgun', active: true });
      else newEntities.push({ x: hx + 0.5, y: hy + 0.5, type: 'health', active: true });
    }
    entities.current = newEntities;
    setEnemiesRemaining(newEntities.filter(e => e.type === 'enemy').length);
  }, [generateMap, generateAssets, setEnemiesRemaining, settings.fov]);

  // Initial Load
  useEffect(() => {
      if (isLoadingSave.current) { isLoadingSave.current = false; return; }
      if (!playerStats.weapons) {
          player.current = {...playerStats, reloading: false, weapons: { rifle: true, shotgun: false }, activeWeapon: 'rifle'};
      } else {
          player.current = {...playerStats, reloading: false}; 
      }
      initLevel();
  }, [playerStats.level, initLevel]); 

  // FLOOR RENDERING HELPER
  const renderFloor = (width: number, height: number, horizonOffset: number) => {
      if (!floorBufferCanvas.current) {
          floorBufferCanvas.current = document.createElement('canvas');
      }
      const fw = Math.floor(width / 2);
      const fh = Math.floor(height / 2);
      
      if (fw <= 0 || fh <= 0) return;

      if (floorBufferCanvas.current.width !== fw || floorBufferCanvas.current.height !== fh) {
          floorBufferCanvas.current.width = fw;
          floorBufferCanvas.current.height = fh;
          const ctx = floorBufferCanvas.current.getContext('2d');
          floorImageData.current = ctx?.createImageData(fw, fh) || null;
          floorUint32View.current = null;
      }

      if (!floorImageData.current || !floorTexture.current) return;
      
      if (!floorUint32View.current) {
           floorUint32View.current = new Uint32Array(floorImageData.current.data.buffer);
      }
      const buf = floorUint32View.current;

      const scaledHorizon = Math.floor(fh / 2 + horizonOffset / 2);
      const texture = floorTexture.current;

      const startY = Math.max(0, scaledHorizon + 1);
      const endY = fh;

      for (let y = startY; y < endY; y++) {
          const p = y - fh / 2 - (horizonOffset / 2);
          if (p === 0) continue;
          
          const posZ = 0.5 * fh; 
          const rowDistance = posZ / p;

          const rayDirX0 = player.current.dirX - player.current.planeX;
          const rayDirY0 = player.current.dirY - player.current.planeY;
          const rayDirX1 = player.current.dirX + player.current.planeX;
          const rayDirY1 = player.current.dirY + player.current.planeY;

          const floorStepX = rowDistance * (rayDirX1 - rayDirX0) / fw;
          const floorStepY = rowDistance * (rayDirY1 - rayDirY0) / fw;

          let floorX = player.current.x + rowDistance * rayDirX0;
          let floorY = player.current.y + rowDistance * rayDirY0;

          const rowOffset = y * fw;

          for (let x = 0; x < fw; x++) {
               const cellX = Math.floor(floorX);
               const cellY = Math.floor(floorY);
               const tx = Math.floor(TEX_WIDTH * (floorX - cellX)) & (TEX_WIDTH - 1);
               const ty = Math.floor(TEX_HEIGHT * (floorY - cellY)) & (TEX_HEIGHT - 1);
               
               floorX += floorStepX;
               floorY += floorStepY;
               
               const color = texture[TEX_WIDTH * ty + tx];
               buf[rowOffset + x] = color;
          }
      }
      floorBufferCanvas.current.getContext('2d')?.putImageData(floorImageData.current, 0, 0);
  };

  const renderFrame = useCallback((dt: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    
    if (width <= 0 || height <= 0) return;

    if (!zBufferRef.current || zBufferRef.current.length !== width) {
        zBufferRef.current = new Float32Array(width);
    }
    const zBuffer = zBufferRef.current;
    
    const palette = currentPalette.current;
    const renderScale = settings.renderScale;

    const lights = lightSourcesCache.current;
    let lightCount = 0;
    const exPool = explosionPool.current;
    for (let i = 0; i < exPool.length; i++) {
        const ex = exPool[i];
        if (ex.active && lightCount < lights.length) {
            const l = lights[lightCount++];
            l.x = ex.x; l.y = ex.y; l.intensity = 5.0 * ex.timer;
        }
    }
    const projPool = projectilePool.current;
    for (let i = 0; i < projPool.length; i++) {
        const p = projPool[i];
        if (p.active && lightCount < lights.length) {
            const l = lights[lightCount++];
            l.x = p.x; l.y = p.y; l.intensity = 2.0;
        }
    }
    if (muzzleFlash.current > 0 && lightCount < lights.length) {
        const l = lights[lightCount++];
        l.x = player.current.x; l.y = player.current.y; l.intensity = muzzleFlash.current * 3.0;
    }

    ctx.fillStyle = palette.CEILING;
    ctx.fillRect(0, 0, width, height);

    const kick = weaponSpringPos.current * (40 / renderScale);
    const horizonOffset = (verticalPos.current + recoilIntensity.current * 2 + pitch.current) / renderScale;

    if (skyTexture.current) {
         ctx.globalAlpha = 0.3 + (muzzleFlash.current * 0.2); 
         const skyOffset = (Math.atan2(player.current.dirY, player.current.dirX) / (Math.PI * 2)) * 512;
         const skyY = height/2 + horizonOffset;
         if (skyY > 0) {
             ctx.drawImage(skyTexture.current, skyOffset, 0, width, skyY);
             ctx.drawImage(skyTexture.current, skyOffset - 512, 0, width, skyY);
         }
         ctx.globalAlpha = 1;
    }

    const horizonLine = height / 2 + horizonOffset;
    if (floorTexture.current) {
        renderFloor(width, height, horizonOffset);
        if (floorBufferCanvas.current) {
            const floorH = height - Math.max(0, horizonLine);
            if (floorH > 0) {
                ctx.drawImage(floorBufferCanvas.current, 0, 0, floorBufferCanvas.current.width, floorBufferCanvas.current.height, 0, 0, width, height);
            }
        }
    } else {
        const floorGrad = ctx.createLinearGradient(0, horizonLine, 0, height);
        floorGrad.addColorStop(0, palette.FOG || '#000');
        floorGrad.addColorStop(1, palette.FLOOR);
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, horizonLine, width, height - horizonLine);
    }
    
    const rays = width;
    const fogHex = palette.FOG || '#000000';
    
    // RAYCASTING LOOP
    for (let x = 0; x < rays; x++) {
      const cameraX = 2 * x / rays - 1;
      const rayDirX = player.current.dirX + player.current.planeX * cameraX;
      const rayDirY = player.current.dirY + player.current.planeY * cameraX;

      let mapX = Math.floor(player.current.x);
      let mapY = Math.floor(player.current.y);
      let sideDistX, sideDistY;
      const deltaDistX = Math.abs(1 / rayDirX);
      const deltaDistY = Math.abs(1 / rayDirY);
      let perpWallDist;
      let stepX, stepY;
      let hit = 0;
      let side = 0; 

      if (rayDirX < 0) { stepX = -1; sideDistX = (player.current.x - mapX) * deltaDistX; } 
      else { stepX = 1; sideDistX = (mapX + 1.0 - player.current.x) * deltaDistX; }
      if (rayDirY < 0) { stepY = -1; sideDistY = (player.current.y - mapY) * deltaDistY; } 
      else { stepY = 1; sideDistY = (mapY + 1.0 - player.current.y) * deltaDistY; }

      while (hit === 0) {
        if (sideDistX < sideDistY) { sideDistX += deltaDistX; mapX += stepX; side = 0; } 
        else { sideDistY += deltaDistY; mapY += stepY; side = 1; }
        if (mapData.current[mapX]?.[mapY] > 0) hit = 1;
      }

      if (side === 0) perpWallDist = (mapX - player.current.x + (1 - stepX) / 2) / rayDirX;
      else perpWallDist = (mapY - player.current.y + (1 - stepY) / 2) / rayDirY;

      zBuffer[x] = perpWallDist;

      const lineHeight = Math.floor(height / perpWallDist);
      let drawStart = -lineHeight / 2 + height / 2 + horizonOffset;
      if (drawStart < 0) drawStart = 0;
      let drawEnd = lineHeight / 2 + height / 2 + horizonOffset;
      if (drawEnd >= height) drawEnd = height - 1;

      let wallX;
      if (side === 0) wallX = player.current.y + perpWallDist * rayDirY;
      else wallX = player.current.x + perpWallDist * rayDirX;
      wallX -= Math.floor(wallX);
      let texX = Math.floor(wallX * TEX_WIDTH);
      if (side === 0 && rayDirX > 0) texX = TEX_WIDTH - texX - 1;
      if (side === 1 && rayDirY < 0) texX = TEX_WIDTH - texX - 1;

      const texType = (mapX + mapY) % 3; 
      const texture = wallTextures.current[texType];
      const flipped = wallTexturesFlipped.current[texType]; // Pre-flipped for reflection
      
      let lightLevel = 1.0;
      for(let i=0; i<lightCount; i++) {
          const src = lights[i];
          const distSq = (mapX + (side===1?wallX:0) - src.x)**2 + (mapY + (side===0?wallX:0) - src.y)**2;
          lightLevel += src.intensity / (1 + distSq * 0.5);
      }
      if (lightLevel > 3.0) lightLevel = 3.0;

      if (texture) {
          ctx.drawImage(texture, texX, 0, 1, TEX_HEIGHT, x, drawStart, 1, drawEnd - drawStart);
          
          const floorLine = drawEnd;
          const reflectionHeight = Math.min((drawEnd - drawStart), height - floorLine);
          if (reflectionHeight > 2 && flipped) {
              ctx.drawImage(flipped, texX, 0, 1, TEX_HEIGHT, x, floorLine, 1, reflectionHeight);
          }

          let shade = side === 1 ? 0.3 : 0;
          if (lightLevel > 1.2) shade = 0; 
          if (shade > 0) {
             ctx.fillStyle = `rgba(0,0,0,${shade})`;
             ctx.fillRect(x, drawStart, 1, drawEnd - drawStart);
          }
      } else {
          ctx.fillStyle = side === 1 ? palette.WALL_DARK : palette.WALL;
          ctx.fillRect(x, drawStart, 1, drawEnd - drawStart);
      }
      
      if (lightLevel > 1.0) {
          ctx.globalCompositeOperation = 'overlay';
          ctx.fillStyle = `rgba(255, 200, 150, ${Math.min(0.5, (lightLevel - 1) * 0.2)})`;
          ctx.fillRect(x, drawStart, 1, drawEnd - drawStart);
          ctx.globalCompositeOperation = 'source-over';
      }

      const fogAmount = Math.min(0.95, (perpWallDist / 15) / lightLevel);
      if (fogAmount > 0.05) { 
        ctx.fillStyle = fogHex; 
        ctx.globalAlpha = fogAmount;
        ctx.fillRect(x, drawStart, 1, drawEnd - drawStart);
        if (floorTexture.current) {
             ctx.fillRect(x, drawEnd, 1, height - drawEnd);
        }
        ctx.globalAlpha = 1;
      }
    }

    // --- SPRITE RENDERING ---
    const pX = player.current.x;
    const pY = player.current.y;
    const pDirX = player.current.dirX;
    const pDirY = player.current.dirY;
    const pPlaneX = player.current.planeX;
    const pPlaneY = player.current.planeY;
    const invDet = 1.0 / (pPlaneX * pDirY - pDirX * pPlaneY);

    let spriteCount = 0;
    const pool = spritePool.current;

    const pushSprite = (item: any, type: string) => {
        if (spriteCount >= pool.length) return; 

        const spriteX = item.x - pX;
        const spriteY = item.y - pY;
        const transformX = invDet * (pDirY * spriteX - pDirX * spriteY);
        const transformY = invDet * (-pPlaneY * spriteX + pPlaneX * spriteY);
        
        if (transformY <= 0.05) return; 

        const screenX = Math.floor((width / 2) * (1 + transformX / transformY));
        
        const s = pool[spriteCount++];
        s.type = type;
        s.data = item;
        s.dist = spriteX*spriteX + spriteY*spriteY;
        s.transformY = transformY;
        s.screenX = screenX;
        s.z = item.z || 0;
    };

    entities.current.forEach(e => { if ((e.active || e.state === 'dead')) pushSprite(e, 'entity'); });
    for(let i=0; i<projPool.length; i++) { if(projPool[i].active) pushSprite(projPool[i], 'projectile'); }
    for(let i=0; i<exPool.length; i++) { if(exPool[i].active) pushSprite(exPool[i], 'explosion'); }
    const pPool = particlePool.current;
    for(let i=0; i<pPool.length; i++) {
        if(pPool[i].active) pushSprite(pPool[i], 'particle');
    }

    const sortedSprites = pool.slice(0, spriteCount).sort((a, b) => b.dist - a.dist);

    for (const sprite of sortedSprites) {
      const distScale = sprite.transformY;
      const spriteHeight = Math.abs(Math.floor(height / distScale));
      const spriteWidth = Math.abs(Math.floor(height / distScale));
      const verticalShift = (sprite.z / distScale) * height; 
      const spriteTop = -spriteHeight / 2 + height / 2 + horizonOffset - verticalShift;
      let spriteLeft = sprite.screenX - spriteWidth / 2;

      if (sprite.type !== 'particle') {
        const centerX = Math.floor(spriteLeft + spriteWidth / 2);
        if (sprite.dist > 0.5) {
            if (centerX >= 0 && centerX < width && sprite.transformY > zBuffer[centerX]) continue; 
        }
      }

      if (sprite.type === 'entity') {
        const e = sprite.data as Entity;
        if (e.state === 'dead' && enemyTexture.current) {
             const squash = spriteHeight * 0.3;
             const corpseTop = spriteTop + spriteHeight - squash;
             ctx.save();
             ctx.globalAlpha = 0.5;
             ctx.translate(spriteLeft + spriteWidth/2, corpseTop + squash/2);
             ctx.rotate(Math.PI / 2); 
             ctx.drawImage(enemyTexture.current, -squash/2, -spriteWidth/2, squash, spriteWidth);
             ctx.restore();
             continue; 
        }
        if (e.type === 'enemy') {
            let tex = enemyTexture.current;
            if (e.enemyClass === 'gunner' && enemyGunnerTexture.current) tex = enemyGunnerTexture.current;
            else if (e.enemyClass === 'grenadier' && enemyGrenadierTexture.current) tex = enemyGrenadierTexture.current;

            if (tex) {
                 const isHit = (Date.now() - (e.lastHitTime || 0)) < 150;
                 if (isHit) spriteLeft += (Math.random() - 0.5) * 20; 
                 ctx.drawImage(tex, spriteLeft, spriteTop, spriteWidth, spriteHeight);
                 
                 // Hit Flash (White)
                 if (isHit && enemyHitTexture.current) {
                      ctx.save(); 
                      ctx.globalAlpha = 0.7; 
                      ctx.drawImage(enemyHitTexture.current, spriteLeft, spriteTop, spriteWidth, spriteHeight); 
                      ctx.restore();
                 }
                 // Crit Flash (Gold)
                 if (isHit && e.lastHitWasCrit && enemyCritTexture.current) {
                      ctx.save();
                      ctx.globalAlpha = 0.8;
                      ctx.globalCompositeOperation = 'lighter';
                      ctx.drawImage(enemyCritTexture.current, spriteLeft - spriteWidth*0.05, spriteTop - spriteHeight*0.05, spriteWidth*1.1, spriteHeight*1.1);
                      ctx.restore();
                 }

                 if (e.health && e.maxHealth) { 
                     ctx.fillStyle = 'red'; ctx.fillRect(spriteLeft, spriteTop-10, spriteWidth, 4); 
                     ctx.fillStyle = '#0f0'; ctx.fillRect(spriteLeft, spriteTop-10, spriteWidth * (e.health/e.maxHealth), 4); 
                 }
            }
        } else if (e.type === 'health' || e.type === 'ammo' || e.type === 'bomb' || e.type === 'shotgun') {
            ctx.fillStyle = e.type === 'health' ? '#22c55e' : (e.type === 'bomb' ? '#f97316' : (e.type === 'shotgun' ? '#fff' : '#f59e0b'));
            ctx.beginPath(); ctx.arc(spriteLeft + spriteWidth/2, spriteTop + spriteHeight/2, spriteWidth/4, 0, Math.PI*2); ctx.fill();
            if(e.type === 'shotgun') { ctx.fillStyle = '#000'; ctx.font = `${Math.max(10, spriteWidth/3)}px monospace`; ctx.textAlign = 'center'; ctx.fillText('SG', spriteLeft + spriteWidth/2, spriteTop + spriteHeight/2 + spriteWidth/10); }
        }
      } else if (sprite.type === 'projectile') {
        ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(spriteLeft + spriteWidth/2, spriteTop + spriteHeight/2, spriteWidth/6, 0, Math.PI*2); ctx.fill();
      } else if (sprite.type === 'explosion') {
        const ex = sprite.data as Explosion;
        ctx.fillStyle = `rgba(255, 100, 0, ${ex.timer})`; ctx.beginPath(); ctx.arc(spriteLeft + spriteWidth/2, spriteTop + spriteHeight/2, (1.5 - ex.timer) * spriteWidth * 1.5, 0, Math.PI*2); ctx.fill();
      } else if (sprite.type === 'particle') {
          const p = sprite.data as Particle;
          const pSize = (p.size / distScale) * 2;
          ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, p.life);
          if (p.type === 'blood' && p.z <= 0.05) { ctx.beginPath(); ctx.ellipse(spriteLeft + spriteWidth/2, spriteTop + spriteHeight/2, pSize, pSize * 0.3, 0, 0, Math.PI*2); ctx.fill(); }
          else { ctx.fillRect(spriteLeft + spriteWidth/2, spriteTop + spriteHeight/2, pSize, pSize); }
          ctx.globalAlpha = 1;
      }
    }

    if (hitFlash.current > 0) {
        ctx.fillStyle = `rgba(220, 38, 38, ${hitFlash.current})`;
        ctx.fillRect(0, 0, width, height);
        hitFlash.current -= dt * 3;
    }

    // --- WEAPON & UI ---
    let weaponY = height - (250 / renderScale);
    const swayX = weaponOffset.current.x * (40 / renderScale);
    const swayY = weaponOffset.current.y * (30 / renderScale);
    const rollAngle = isWallRunning.current ? (wallRunSide.current * -0.1) : (keys.current['KeyA'] ? -0.02 : keys.current['KeyD'] ? 0.02 : 0);
    
    let weaponRot = rollAngle;
    const kickAmount = kick;
    const slideOffset = kickAmount; 

    // MELEE ANIMATION LOGIC
    let meleeOffsetX = 0;
    let meleeOffsetY = 0;
    if (meleeAnim.current > 0) {
        const t = 1.0 - meleeAnim.current; 
        if (t < 0.2) {
             const windup = t / 0.2;
             meleeOffsetX = -windup * 30;
             meleeOffsetY = windup * 20;
             weaponRot -= windup * 0.2;
        } else {
             const strikeT = (t - 0.2) / 0.8; 
             const swing = Math.sin(strikeT * Math.PI); 
             meleeOffsetX = swing * 160; 
             meleeOffsetY = swing * 80;  
             weaponRot += swing * 0.8;   
        }
    }

    if (!player.current.reloading) { 
        weaponY += swayY + kickAmount * 0.5 + meleeOffsetY; 
        weaponRot += swayX * 0.05 - kickAmount * 0.005; 
        weaponRot -= kickAmount * 0.002;
    }
    const weaponX = width / 2 + swayX + (keys.current['KeyA'] ? -20 : keys.current['KeyD'] ? 20 : 0) / renderScale + meleeOffsetX;
    
    ctx.save(); ctx.translate(weaponX, weaponY); ctx.rotate(weaponRot); ctx.scale(1/renderScale, 1/renderScale); 
    if (player.current.activeWeapon === 'rifle') {
        const gradBody = ctx.createLinearGradient(-20, 0, 20, 0); gradBody.addColorStop(0, '#0f172a'); gradBody.addColorStop(0.5, '#334155'); gradBody.addColorStop(1, '#0f172a');
        ctx.fillStyle = gradBody; ctx.fillRect(-20, 0, 40, 200); ctx.fillStyle = '#020617'; ctx.fillRect(-15, -20, 30, 40);
        const slideY = -120 + slideOffset * 3; 
        const gradSlide = ctx.createLinearGradient(-18, 0, 18, 0); gradSlide.addColorStop(0, '#334155'); gradSlide.addColorStop(0.5, '#64748b'); gradSlide.addColorStop(1, '#334155');
        ctx.fillStyle = gradSlide; ctx.fillRect(-18, slideY, 36, 140);
        const energyColor = player.current.reloading || player.current.ammo === 0 ? '#ef4444' : '#0ea5e9';
        ctx.fillStyle = energyColor; ctx.shadowColor = energyColor; ctx.shadowBlur = 15; ctx.fillRect(-4, slideY + 20, 8, 80); ctx.shadowBlur = 0;
        ctx.fillStyle = energyColor; ctx.font = '20px "Share Tech Mono"'; ctx.textAlign = 'center'; ctx.fillText(player.current.ammo.toString().padStart(2, '0'), 0, -20);
    } else {
        ctx.fillStyle = '#1c1917'; ctx.fillRect(-25, 0, 50, 180); 
        const barrelY = -100 + slideOffset * 6; 
        ctx.fillStyle = '#44403c'; ctx.beginPath(); ctx.arc(-10, barrelY, 12, 0, Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(10, barrelY, 12, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#292524'; ctx.fillRect(-22, barrelY, 44, 150);
        ctx.fillStyle = '#78350f'; const reloadProgress = player.current.reloading ? (reloadTimer.current / RELOAD_TIME) : 0;
        ctx.fillRect(-24, barrelY + 60 + (player.current.reloading ? Math.sin(reloadProgress * Math.PI * 2) * 40 : 0), 48, 60);
    }
    ctx.restore();

    if (muzzleFlash.current > 0 && muzzleFlashTexture.current) {
      const size = (100 + Math.random() * 50) / renderScale;
      ctx.globalAlpha = muzzleFlash.current;
      ctx.save(); ctx.translate(weaponX, weaponY - (60 / renderScale)); ctx.rotate(Math.random() * Math.PI);
      ctx.drawImage(muzzleFlashTexture.current, -size/2, -size/2, size, size); ctx.restore();
      ctx.globalAlpha = 1;
      muzzleFlash.current -= dt * 10;
    }
    
    if (hitMarker.current > 0) {
        ctx.strokeStyle = `rgba(255, 255, 255, ${hitMarker.current})`; ctx.lineWidth = 2; ctx.beginPath();
        const cx = width/2, cy = height/2;
        ctx.moveTo(cx-10, cy-10); ctx.lineTo(cx-4, cy-4); ctx.moveTo(cx+10, cy-10); ctx.lineTo(cx+4, cy-4);
        ctx.moveTo(cx-10, cy+10); ctx.lineTo(cx-4, cy+4); ctx.moveTo(cx+10, cy+10); ctx.lineTo(cx+4, cy+4);
        ctx.stroke(); hitMarker.current -= dt * 3;
    }

    const vignette = ctx.createRadialGradient(width/2, height/2, height/3, width/2, height/2, height);
    vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(0,0,0,0.8)');
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, width, height);

    // MINIMAP
    const mmScale = 5, mmSize = MAP_SIZE * mmScale, mmX = width - mmSize - 20, mmY = height - mmSize - 120; 
    ctx.save(); ctx.translate(mmX, mmY); ctx.fillStyle = 'rgba(0, 10, 20, 0.8)'; ctx.fillRect(0, 0, mmSize, mmSize);
    ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, mmSize, mmSize);
    ctx.fillStyle = 'rgba(14, 165, 233, 0.6)';
    for(let x=0; x<MAP_SIZE; x++) for(let y=0; y<MAP_SIZE; y++) if (mapData.current[x][y] > 0) ctx.fillRect(x*mmScale, y*mmScale, mmScale, mmScale);
    
    // Draw Entities on Minimap
    entities.current.forEach(e => {
        if (e.active && e.type === 'enemy') { ctx.fillStyle = '#ef4444'; ctx.fillRect(e.x*mmScale - 2, e.y*mmScale - 2, 4, 4); }
        else if (e.active && (e.type === 'health' || e.type === 'shotgun' || e.type === 'bomb')) { ctx.fillStyle = '#22c55e'; ctx.fillRect(e.x*mmScale - 2, e.y*mmScale - 2, 4, 4); }
    });

    // Draw Player Icon (Green Dot + View Cone)
    const pmmX = player.current.x * mmScale;
    const pmmY = player.current.y * mmScale;
    ctx.translate(pmmX, pmmY);
    ctx.rotate(Math.atan2(player.current.dirY, player.current.dirX));
    // View Cone
    ctx.fillStyle = 'rgba(34, 197, 94, 0.3)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 40, -Math.PI/6, Math.PI/6);
    ctx.fill();
    // Player Dot
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    if (notification.current && notification.current.alpha > 0) {
        ctx.save(); ctx.globalAlpha = Math.min(1, notification.current.alpha);
        ctx.fillStyle = '#fff'; ctx.shadowColor = '#0ea5e9'; ctx.shadowBlur = 15; ctx.font = '40px "Orbitron"'; ctx.textAlign = 'center'; ctx.fillText(notification.current.text, width/2, height/4);
        ctx.restore(); notification.current.alpha -= dt * 0.8;
    }
    if (showClickToEngage) {
        ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#0ea5e9'; ctx.font = '30px "Orbitron"'; ctx.textAlign = 'center'; ctx.fillText("CLICK TO ENGAGE", width/2, height/2);
    }
  }, [showClickToEngage, settings.renderScale]);

  const update = useCallback((dt: number) => {
    if (player.current.health <= 0) {
      if (gameState !== GameState.GAME_OVER) setGameState(GameState.GAME_OVER);
      return;
    }
    
    // Clean up damage events
    const now = Date.now();
    player.current.damageEvents = player.current.damageEvents.filter(e => now - e.time < 1500);

    // 1. Player Physics & Input
    const p = player.current;
    let moveSpeed = MOVE_SPEED * settings.movementSpeedMultiplier * dt;
    if (keys.current['ShiftLeft']) moveSpeed *= 1.5;

    let dx = 0, dy = 0;
    if (keys.current['KeyW']) { dx += p.dirX; dy += p.dirY; }
    if (keys.current['KeyS']) { dx -= p.dirX; dy -= p.dirY; }
    if (keys.current['KeyD']) { dx += p.planeX; dy += p.planeY; }
    if (keys.current['KeyA']) { dx -= p.planeX; dy -= p.planeY; }

    // Weapon Switching
    if (keys.current['Digit1']) p.activeWeapon = 'rifle';
    if (keys.current['Digit2'] && p.weapons.shotgun) p.activeWeapon = 'shotgun';

    // Reload
    if (keys.current['KeyR'] && !p.reloading && p.ammo < MAX_AMMO) {
        p.reloading = true;
        reloadTimer.current = RELOAD_TIME;
        audioService.playReload();
    }
    if (p.reloading) {
        reloadTimer.current -= dt;
        if (reloadTimer.current <= 0) {
            p.reloading = false;
            p.ammo = MAX_AMMO;
        }
    }

    // Advanced Collision & Movement
    if (dx !== 0 || dy !== 0) {
        footstepTimer.current -= dt;
        if (footstepTimer.current <= 0) {
             audioService.playFootstep(keys.current['ShiftLeft']);
             footstepTimer.current = keys.current['ShiftLeft'] ? 0.3 : 0.5;
        }
        
        // BUFFERED WALL COLLISION
        const buffer = COLLISION_DIST;
        
        // Move X
        const nextX = p.x + dx * moveSpeed;
        // Check the tile we are moving towards with a buffer
        const checkX = dx > 0 ? nextX + buffer : nextX - buffer;
        if (mapData.current[Math.floor(checkX)][Math.floor(p.y)] === 0) {
            p.x = nextX;
        }

        // Move Y
        const nextY = p.y + dy * moveSpeed;
        const checkY = dy > 0 ? nextY + buffer : nextY - buffer;
        if (mapData.current[Math.floor(p.x)][Math.floor(checkY)] === 0) {
            p.y = nextY;
        }
        
        // Bobbing
        bobTime.current += dt * 10;
        weaponOffset.current.x = Math.sin(bobTime.current) * 0.5;
        weaponOffset.current.y = Math.abs(Math.sin(bobTime.current * 2)) * 0.5;
    } else {
        weaponOffset.current.x *= 0.9;
        weaponOffset.current.y *= 0.9;
    }

    // Weapon Spring Physics
    weaponSpringPos.current += weaponSpringVel.current * dt;
    weaponSpringVel.current += (-150 * weaponSpringPos.current - 15 * weaponSpringVel.current) * dt; 
    recoilIntensity.current *= 0.9;

    // Shooting
    if (mouseLeft.current && !p.reloading && lastShotTime.current + (p.activeWeapon === 'shotgun' ? SHOTGUN.FIRE_RATE : FIRE_RATE) < Date.now()) {
        if (p.ammo > 0) {
            p.ammo--;
            lastShotTime.current = Date.now();
            muzzleFlash.current = 1.0;
            weaponSpringVel.current += p.activeWeapon === 'shotgun' ? 20 : 5;
            recoilIntensity.current = p.activeWeapon === 'shotgun' ? 0.5 : 0.1;
            
            if (p.activeWeapon === 'rifle') audioService.playShoot();
            else audioService.playShotgun();

            // Hitscan Logic
            const shootRay = (spread: number) => {
                 const rayDirX = p.dirX + p.planeX * spread;
                 const rayDirY = p.dirY + p.planeY * spread;
                 
                 let mapX = Math.floor(p.x), mapY = Math.floor(p.y);
                 let sideDistX, sideDistY;
                 const deltaDistX = Math.abs(1/rayDirX), deltaDistY = Math.abs(1/rayDirY);
                 const stepX = rayDirX < 0 ? -1 : 1, stepY = rayDirY < 0 ? -1 : 1;
                 
                 sideDistX = (rayDirX < 0) ? (p.x - mapX) * deltaDistX : (mapX + 1 - p.x) * deltaDistX;
                 sideDistY = (rayDirY < 0) ? (p.y - mapY) * deltaDistY : (mapY + 1 - p.y) * deltaDistY;
                 
                 let hit = 0, side = 0;
                 let dist = 0;
                 while(hit === 0 && dist < 20) { // Max range
                     if(sideDistX < sideDistY) { sideDistX += deltaDistX; mapX += stepX; dist = sideDistX; side = 0; }
                     else { sideDistY += deltaDistY; mapY += stepY; dist = sideDistY; side = 1; }
                     if(mapData.current[mapX]?.[mapY] > 0) hit = 1;
                 }
                 
                 // Check enemies along ray
                 let hitEnemy = null;
                 let minEDist = dist; // Start with wall dist
                 entities.current.forEach(e => {
                     if(e.type === 'enemy' && e.state !== 'dead') {
                         // Simple circle intersection
                         const ex = e.x - p.x;
                         const ey = e.y - p.y;
                         // Project enemy pos onto ray
                         const proj = (ex * rayDirX + ey * rayDirY) / (rayDirX*rayDirX + rayDirY*rayDirY);
                         if(proj > 0 && proj < minEDist) {
                             const perpX = ex - proj * rayDirX;
                             const perpY = ey - proj * rayDirY;
                             if(Math.sqrt(perpX*perpX + perpY*perpY) < 0.3) { // Hitbox width
                                 minEDist = proj;
                                 hitEnemy = e;
                             }
                         }
                     }
                 });
                 
                 if(hitEnemy) {
                     const e = hitEnemy as Entity;
                     e.health = (e.health || 0) - (p.activeWeapon === 'shotgun' ? SHOTGUN.DAMAGE : 1);
                     e.lastHitTime = Date.now();
                     spawnParticles(e.x, e.y, 0, 5, 'blood', '#f00');
                     audioService.playEnemyHit(false);
                     hitMarker.current = 1.0;
                     if(e.health <= 0) {
                         e.state = 'dead';
                         p.score += 100;
                         audioService.playEnemyHit(true);
                         killsSinceDrop.current++;
                         if (killsSinceDrop.current >= BOMB_DROP_RATE) {
                             entities.current.push({ x: e.x, y: e.y, type: 'bomb', active: true });
                             killsSinceDrop.current = 0;
                         }
                     }
                 } else if (hit === 1) {
                     spawnParticles(p.x + rayDirX * dist, p.y + rayDirY * dist, 0, 3, 'spark', '#fff');
                 }
            };
            
            if (p.activeWeapon === 'shotgun') {
                for(let i=0; i<SHOTGUN.PELLETS; i++) shootRay((Math.random() - 0.5) * SHOTGUN.SPREAD);
            } else {
                shootRay(0);
            }
        } else {
            // Click empty
            if(!p.reloading) {
                 p.reloading = true;
                 reloadTimer.current = RELOAD_TIME;
                 audioService.playReload();
            }
        }
    }

    // Entities Logic
    let activeEnemies = 0;
    entities.current.forEach(e => {
        if(e.type === 'enemy') {
            if (e.state === 'dead') return;
            activeEnemies++;
            
            // Move towards player
            const dx = p.x - e.x;
            const dy = p.y - e.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            
            if (dist > 1 && dist < 15) { // Vision range
                const stats = e.enemyClass === 'trooper' ? ENEMY_CLASSES.TROOPER : (e.enemyClass === 'gunner' ? ENEMY_CLASSES.GUNNER : ENEMY_CLASSES.GRENADIER);
                const speed = stats.speed * dt;
                
                // Simple potential field / avoidance to stop bunching (optional improvement)
                const moveX = (dx / dist) * speed;
                const moveY = (dy / dist) * speed;
                
                // Simple Enemy Collision
                if(mapData.current[Math.floor(e.x + moveX)][Math.floor(e.y)] === 0) e.x += moveX;
                if(mapData.current[Math.floor(e.x)][Math.floor(e.y + moveY)] === 0) e.y += moveY;
            }
            
            // Attack
            if (dist < (e.enemyClass === 'grenadier' ? 8 : 4) && Date.now() - (e.lastAttackTime || 0) > ENEMY_ATTACK_COOLDOWN) {
                // Raycast visibility check (Line of Sight)
                let hasLOS = true;
                const losDX = p.x - e.x;
                const losDY = p.y - e.y;
                const losDist = Math.sqrt(losDX*losDX + losDY*losDY);
                const stepCount = Math.ceil(losDist * 2); // Check every 0.5 units roughly
                
                for(let i=1; i<stepCount; i++) {
                    const t = i / stepCount;
                    const checkX = Math.floor(e.x + losDX * t);
                    const checkY = Math.floor(e.y + losDY * t);
                    if(mapData.current[checkX]?.[checkY] > 0) {
                        hasLOS = false;
                        break;
                    }
                }

                if (hasLOS) {
                    p.health -= (e.enemyClass === 'gunner' ? 8 : 5);
                    e.lastAttackTime = Date.now();
                    hitFlash.current = 0.5;
                    audioService.playMeleeHit(); // Reuse hit sound for getting hit
                    // Record damage direction
                    p.damageEvents.push({
                        sourceX: e.x,
                        sourceY: e.y,
                        time: Date.now()
                    });
                }
            }
        } else if (e.active) {
            // Pickups
            const dist = Math.sqrt((p.x - e.x)**2 + (p.y - e.y)**2);
            if (dist < 0.5) {
                if (e.type === 'health' && p.health < 100) {
                    p.health = Math.min(100, p.health + 25);
                    e.active = false;
                    audioService.playPickup();
                    notification.current = { text: "VITALITY RESTORED", alpha: 2.0 };
                } else if (e.type === 'shotgun') {
                    p.weapons.shotgun = true;
                    e.active = false;
                    audioService.playPickup();
                    notification.current = { text: "SHOTGUN ACQUIRED", alpha: 2.0 };
                } else if (e.type === 'bomb') {
                    p.bombs = Math.min(MAX_BOMBS, p.bombs + 1);
                    e.active = false;
                    audioService.playPickup();
                }
            }
        }
    });

    // Particle Updates
    particlePool.current.forEach(pt => {
        if (pt.active) {
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.z += pt.vz * dt;
            pt.vz -= pt.gravity * dt;
            pt.life -= pt.decay * dt;
            if (pt.life <= 0 || pt.z < 0) pt.active = false;
        }
    });

    // Sync UI
    if (uiSyncAccumulator.current > 0.1 || forceUiUpdate.current) {
        setPlayerStats({...player.current});
        setEnemiesRemaining(activeEnemies);
        uiSyncAccumulator.current = 0;
        forceUiUpdate.current = false;
        
        if (activeEnemies === 0 && !levelUpdateTriggered.current) {
             levelUpdateTriggered.current = true;
             setTimeout(onLevelComplete, 2000);
        }
    }
    uiSyncAccumulator.current += dt;
    
  }, [gameState, setGameState, setPlayerStats, setEnemiesRemaining, onLevelComplete, settings.movementSpeedMultiplier]);

  // GAME LOOP
  useEffect(() => {
    let animationFrameId: number;

    const loop = (timestamp: number) => {
      const dt = Math.min((timestamp - lastTime.current) / 1000, 0.1); // Cap dt
      lastTime.current = timestamp;

      if (gameState === GameState.PLAYING) {
         update(dt);
         renderFrame(dt);
      }
      
      animationFrameId = requestAnimationFrame(loop);
    };
    
    // Start loop
    lastTime.current = performance.now();
    animationFrameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animationFrameId);
  }, [gameState, update, renderFrame]);

  // INPUT LISTENERS
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => { keys.current[e.code] = true; };
    const handleKeyUp = (e: KeyboardEvent) => { keys.current[e.code] = false; };
    
    const handleMouseMove = (e: MouseEvent) => {
      if (gameState !== GameState.PLAYING || isLocked.current === false) return;
      const sensitivity = settings.mouseSensitivity;
      const rot = -e.movementX * sensitivity;
      
      // Rotate Player
      const oldDirX = player.current.dirX;
      player.current.dirX = player.current.dirX * Math.cos(rot) - player.current.dirY * Math.sin(rot);
      player.current.dirY = oldDirX * Math.sin(rot) + player.current.dirY * Math.cos(rot);
      
      // Rotate Plane (Must match Dir rotation to maintain FOV)
      const oldPlaneX = player.current.planeX;
      player.current.planeX = player.current.planeX * Math.cos(rot) - player.current.planeY * Math.sin(rot);
      player.current.planeY = oldPlaneX * Math.sin(rot) + player.current.planeY * Math.cos(rot);
      
      // Pitch (Look Up/Down)
      pitch.current -= e.movementY * 500 * sensitivity; 
      pitch.current = Math.max(-200, Math.min(200, pitch.current));
    };

    const handleMouseDown = () => { mouseLeft.current = true; };
    const handleMouseUp = () => { mouseLeft.current = false; };
    
    const handlePointerLockChange = () => {
        isLocked.current = document.pointerLockElement === canvasRef.current;
        setShowClickToEngage(!isLocked.current && gameState === GameState.PLAYING);
    };
    
    const handleClick = () => {
        if (gameState === GameState.PLAYING && !isLocked.current) {
            canvasRef.current?.requestPointerLock();
        }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('pointerlockchange', handlePointerLockChange);
    const canvas = canvasRef.current;
    if (canvas) canvas.addEventListener('click', handleClick);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      if (canvas) canvas.removeEventListener('click', handleClick);
    };
  }, [gameState, settings.mouseSensitivity]);

  return (
    <canvas 
      ref={canvasRef} 
      width={window.innerWidth / settings.renderScale} 
      height={window.innerHeight / settings.renderScale}
      className="block w-full h-full cursor-none"
      style={{ imageRendering: 'pixelated' }}
    />
  );
};

export const GameEngine = React.memo(GameEngineComponent, (prev, next) => {
    return prev.gameState === next.gameState && 
           prev.playerStats.level === next.playerStats.level && 
           prev.settings.mouseSensitivity === next.settings.mouseSensitivity &&
           prev.settings.masterVolume === next.settings.masterVolume &&
           prev.settings.movementSpeedMultiplier === next.settings.movementSpeedMultiplier &&
           prev.settings.fov === next.settings.fov &&
           prev.settings.renderScale === next.settings.renderScale &&
           prev.missionIntel === next.missionIntel;
});