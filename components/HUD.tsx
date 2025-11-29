

import React, { useEffect, useState } from 'react';
import { PlayerState, GameState, Entity } from '../types';
import { MAX_AMMO } from '../constants';

interface HUDProps {
  playerState: PlayerState;
  gameState: GameState;
  missionIntel: { title: string; objective: string } | null;
  enemiesRemaining: number;
}

export const HUD: React.FC<HUDProps> = ({ playerState, gameState, missionIntel, enemiesRemaining }) => {
  if (gameState !== GameState.PLAYING) return null;

  const isLowAmmo = playerState.ammo < MAX_AMMO * 0.3;
  const isReloading = playerState.reloading;

  return (
    <div className="absolute inset-0 pointer-events-none p-6 flex flex-col justify-between crt-overlay">
      {/* Top Bar */}
      <div className="flex justify-between items-start">
        <div className="bg-black/60 border border-sky-500 p-3 backdrop-blur-sm transform skew-x-[-10deg]">
          <h2 className="text-sky-400 font-display text-xs tracking-widest mb-1">LEVEL {playerState.level} // {missionIntel?.title || 'LOADING...'}</h2>
          <p className="text-white font-mono text-sm">{missionIntel?.objective || 'Standby for uplink...'}</p>
        </div>
        <div className="flex flex-col items-end">
            <div className="bg-black/60 border border-purple-500 p-3 backdrop-blur-sm transform skew-x-[10deg] mb-2">
                <div className="text-purple-400 font-display text-xs tracking-widest text-right">SCORE_INDEX</div>
                <div className="text-white font-mono text-xl text-right">{playerState.score.toString().padStart(6, '0')}</div>
            </div>
            <div className={`bg-black/60 border p-2 backdrop-blur-sm transform skew-x-[10deg] ${enemiesRemaining === 0 ? 'border-green-500 animate-pulse' : 'border-red-500'}`}>
                <div className={`font-display text-xs tracking-widest text-right ${enemiesRemaining === 0 ? 'text-green-500' : 'text-red-500'}`}>
                    {enemiesRemaining === 0 ? 'AREA CLEARED' : 'HOSTILES REMAINING'}
                </div>
                <div className="text-white font-mono text-xl text-right">{enemiesRemaining}</div>
            </div>
        </div>
      </div>

      {/* Crosshair & Central Notifications */}
      <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
        {/* Crosshair */}
        <div className={`transition-all duration-200 ${isReloading ? 'opacity-0 scale-50' : 'opacity-100 scale-100'}`}>
          <div className="w-1 h-1 bg-white rounded-full shadow-[0_0_10px_#fff]"></div>
          <div className={`absolute border border-white/30 rounded-full top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 ${playerState.activeWeapon === 'shotgun' ? 'w-16 h-16 border-dashed' : 'w-8 h-8'}`}></div>
        </div>

        {/* Reload Warning */}
        {isReloading && (
          <div className="mt-8 text-sky-400 font-display text-sm tracking-[0.2em] animate-pulse">
            RELOADING...
          </div>
        )}
        
        {/* Low Ammo Warning */}
        {!isReloading && isLowAmmo && playerState.ammo > 0 && (
          <div className="mt-8 text-red-500 font-mono text-xs animate-bounce">
            LOW AMMO [R]
          </div>
        )}

        {!isReloading && playerState.ammo === 0 && (
          <div className="mt-8 text-red-500 font-display text-sm tracking-widest animate-pulse">
            EMPTY - RELOAD [R]
          </div>
        )}
        
        {enemiesRemaining === 0 && (
            <div className="mt-16 text-green-400 font-display text-lg tracking-widest animate-bounce">
                SECTOR SECURE - UPLOADING...
            </div>
        )}

        {/* Damage Indicators */}
        {playerState.damageEvents && playerState.damageEvents.map((evt, i) => {
             const now = Date.now();
             const life = 1 - (now - evt.time) / 1000;
             if (life <= 0) return null;
             
             // Calculate angle relative to player looking direction
             const dx = evt.sourceX - playerState.x;
             const dy = evt.sourceY - playerState.y;
             const angleToSource = Math.atan2(dy, dx);
             const playerAngle = Math.atan2(playerState.dirY, playerState.dirX);
             let relativeAngle = angleToSource - playerAngle;
             // Normalize to -PI to PI
             while (relativeAngle > Math.PI) relativeAngle -= 2 * Math.PI;
             while (relativeAngle < -Math.PI) relativeAngle += 2 * Math.PI;

             // Convert to degrees and rotate visual (CSS rotate 0 is UP, but our calculation 0 is RIGHT, so adjust by 90deg)
             const rotationDeg = (relativeAngle * 180 / Math.PI) + 90;

             return (
                 <div 
                    key={evt.time + i}
                    className="absolute top-1/2 left-1/2 w-[300px] h-[300px] pointer-events-none -translate-x-1/2 -translate-y-1/2"
                    style={{ 
                        transform: `translate(-50%, -50%) rotate(${rotationDeg}deg)`,
                        opacity: life
                    }}
                 >
                     <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[20px] border-l-transparent border-r-[20px] border-r-transparent border-t-[40px] border-t-red-500 drop-shadow-[0_0_10px_rgba(239,68,68,0.8)]"></div>
                 </div>
             )
        })}
      </div>

      {/* Bottom Bar */}
      <div className="flex justify-between items-end">
        <div className="flex gap-4 items-end">
            <div className="bg-black/60 border-l-4 border-l-green-500 p-4 w-64 backdrop-blur-sm skew-x-[-10deg] clip-path-polygon">
            <div className="text-xs text-green-400 font-display mb-1">VITALITY</div>
            <div className="h-4 bg-gray-800 w-full relative">
                <div 
                className="h-full bg-green-500 transition-all duration-200" 
                style={{ width: `${playerState.health}%` }}
                ></div>
            </div>
            <div className="text-right text-green-300 font-mono text-lg mt-1">{playerState.health}%</div>
            </div>
            
            {/* Bombs Indicator */}
            <div className="bg-black/60 border-l-4 border-l-orange-500 p-4 w-24 backdrop-blur-sm skew-x-[-10deg] clip-path-polygon">
                <div className="text-xs text-orange-400 font-display mb-1">EXPLOSIVES</div>
                <div className="text-2xl text-white font-mono text-right">{playerState.bombs} <span className="text-sm text-gray-400">[G]</span></div>
            </div>
        </div>

        {/* Weapon Selector */}
        <div className="flex flex-col items-end gap-2">
            <div className="flex gap-2">
                <div className={`p-2 border transition-all ${playerState.activeWeapon === 'rifle' ? 'border-sky-500 bg-sky-900/50' : 'border-gray-700 bg-black/50 text-gray-500'}`}>
                    <span className="font-mono text-xs">[1] RIFLE</span>
                </div>
                {playerState.weapons?.shotgun && (
                    <div className={`p-2 border transition-all ${playerState.activeWeapon === 'shotgun' ? 'border-sky-500 bg-sky-900/50' : 'border-gray-700 bg-black/50 text-gray-500'}`}>
                        <span className="font-mono text-xs">[2] SHOTGUN</span>
                    </div>
                )}
            </div>

            <div className={`bg-black/60 border-r-4 p-4 w-48 backdrop-blur-sm skew-x-[10deg] transition-colors duration-300 ${isLowAmmo ? 'border-r-red-500' : 'border-r-sky-500'}`}>
            <div className={`text-xs font-display mb-1 text-right ${isLowAmmo ? 'text-red-400' : 'text-sky-400'}`}>MUNITIONS</div>
            <div className="text-4xl text-white font-display text-right tracking-tighter">
                {playerState.ammo} <span className="text-sm text-gray-400">/ {MAX_AMMO}</span>
            </div>
            </div>
        </div>
      </div>
    </div>
  );
};