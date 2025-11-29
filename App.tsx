

import React, { useState, useEffect } from 'react';
import { GameEngine } from './components/GameEngine';
import { HUD } from './components/HUD';
import { GameState, PlayerState, MissionIntel, GameSettings } from './types';
import { getMissionIntel } from './services/geminiService';
import { audioService } from './services/audioService';
import { PALETTES } from './constants';

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>(GameState.MENU);
  const [gameId, setGameId] = useState(0); 
  const [playerStats, setPlayerStats] = useState<PlayerState>({
    x: 0, y: 0, dirX: 0, dirY: 0, planeX: 0, planeY: 0,
    health: 100, ammo: 20, bombs: 1, score: 0, reloading: false, level: 1,
    weapons: { rifle: true, shotgun: false },
    activeWeapon: 'rifle',
    damageEvents: []
  });
  const [enemiesRemaining, setEnemiesRemaining] = useState(0);
  const [missionIntel, setMissionIntel] = useState<MissionIntel | null>(null);
  const [loading, setLoading] = useState(false);
  
  // Progression State
  const [maxUnlockedLevel, setMaxUnlockedLevel] = useState(1);
  
  // Settings State
  const [settings, setSettings] = useState<GameSettings>({
    masterVolume: 0.4,
    mouseSensitivity: 0.002,
    movementSpeedMultiplier: 1.0,
    fov: 0.66,
    renderScale: 1
  });
  
  const [showSettings, setShowSettings] = useState(false);

  const updateSettings = (newSettings: Partial<GameSettings>) => {
    const updated = { ...settings, ...newSettings };
    setSettings(updated);
    audioService.setVolume(updated.masterVolume);
  };

  const startGame = async (level: number = 1) => {
    setLoading(true);
    // Reset player state for new session
    setPlayerStats({
        x: 0, y: 0, dirX: 0, dirY: 0, planeX: 0, planeY: 0,
        health: 100, ammo: 20, bombs: 1, score: playerStats.score, reloading: false, level: level,
        weapons: { rifle: true, shotgun: false },
        activeWeapon: 'rifle',
        damageEvents: []
    });
    setGameId(prev => prev + 1);
    
    audioService.resume();
    audioService.playAmbience();
    const intel = await getMissionIntel();
    setMissionIntel(intel);
    setLoading(false);
    setGameState(GameState.PLAYING);
  };

  const quitToMenu = () => {
    setGameId(prev => prev + 1);
    setGameState(GameState.MENU);
    setShowSettings(false);
    setPlayerStats(prev => ({ ...prev, level: 1, score: 0, health: 100, bombs: 1, damageEvents: [] }));
  };

  const quickRestart = () => {
     setGameId(prev => prev + 1);
     setPlayerStats({
        x: 0, y: 0, dirX: 0, dirY: 0, planeX: 0, planeY: 0,
        health: 100, ammo: 20, bombs: 1, score: 0, reloading: false, level: 1,
        weapons: { rifle: true, shotgun: false },
        activeWeapon: 'rifle',
        damageEvents: []
    });
    setGameState(GameState.PLAYING);
  }

  const resumeGame = () => {
      setGameState(GameState.PLAYING);
      setShowSettings(false);
  };

  const handleLevelComplete = () => {
      const nextLevel = playerStats.level + 1;
      setMaxUnlockedLevel(prev => Math.max(prev, nextLevel));
      setPlayerStats(prev => ({ ...prev, level: nextLevel }));
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-black text-white cursor-default select-none">
      {/* Game Layer */}
      <GameEngine 
        key={gameId}
        gameState={gameState} 
        setGameState={setGameState}
        playerStats={playerStats}
        setPlayerStats={setPlayerStats}
        setMissionIntel={setMissionIntel}
        missionIntel={missionIntel}
        setEnemiesRemaining={setEnemiesRemaining}
        enemiesRemaining={enemiesRemaining}
        settings={settings}
        onLevelComplete={handleLevelComplete}
      />

      {/* UI Layer */}
      <HUD 
        playerState={playerStats} 
        gameState={gameState} 
        missionIntel={missionIntel} 
        enemiesRemaining={enemiesRemaining}
      />

      {/* Menu Screens */}
      {gameState === GameState.MENU && !showSettings && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-50 crt-overlay">
          <div className="max-w-md w-full p-8 border-2 border-sky-500 bg-black/90 shadow-[0_0_50px_rgba(14,165,233,0.3)] pointer-events-auto relative">
            <h1 className="text-5xl font-display text-transparent bg-clip-text bg-gradient-to-r from-sky-400 to-purple-500 mb-2">NEON CATALYST</h1>
            <div className="h-0.5 w-full bg-sky-900 mb-6"></div>
            
            <p className="text-gray-400 font-mono mb-6 text-sm">
              SYSTEM READY. NEURAL LINK ESTABLISHED.<br/>
              AWAITING OPERATOR INPUT.
            </p>

            {loading ? (
              <div className="text-center font-mono text-sky-400 animate-pulse">
                &gt; DECRYPTING MISSION PARAMETERS...
              </div>
            ) : (
              <div className="space-y-4">
                <button 
                  onClick={() => startGame(1)}
                  className="w-full py-4 bg-sky-600 hover:bg-sky-500 text-black font-bold font-display tracking-widest transition-all clip-path-polygon hover:translate-x-1"
                >
                  INITIATE PROTOCOL
                </button>
                <button 
                  onClick={() => setGameState(GameState.LEVEL_SELECT)}
                  className="w-full py-2 border border-sky-500 text-sky-500 hover:bg-sky-900/50 font-display tracking-widest transition-all clip-path-polygon"
                >
                  MISSION SELECT
                </button>
                <button 
                  onClick={() => setShowSettings(true)}
                  className="w-full py-2 border border-gray-600 text-gray-400 hover:text-white hover:border-white font-display tracking-widest transition-all clip-path-polygon"
                >
                  SETTINGS
                </button>
              </div>
            )}
            
            <div className="mt-8 text-xs text-gray-600 font-mono">
              WASD: Move | MOUSE: Look | CLICK: Shoot | G: Grenade | ESC: Settings
            </div>
          </div>
        </div>
      )}

      {/* Level Select Screen */}
      {gameState === GameState.LEVEL_SELECT && (
         <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-50 crt-overlay">
            <div className="max-w-2xl w-full p-8 border-2 border-purple-500 bg-black/90 shadow-[0_0_50px_rgba(168,85,247,0.3)] pointer-events-auto relative">
                <h2 className="text-3xl font-display text-purple-400 mb-6">SECTOR SELECTION</h2>
                <div className="grid grid-cols-2 gap-4">
                    {PALETTES.map((_, index) => {
                        const levelNum = index + 1;
                        const isLocked = levelNum > maxUnlockedLevel;
                        return (
                            <button
                                key={levelNum}
                                disabled={isLocked}
                                onClick={() => startGame(levelNum)}
                                className={`p-4 border clip-path-polygon text-left transition-all ${
                                    isLocked 
                                    ? 'border-gray-800 text-gray-600 cursor-not-allowed bg-black' 
                                    : 'border-purple-500 text-white hover:bg-purple-900/30 cursor-pointer'
                                }`}
                            >
                                <div className="font-display text-xl mb-1">
                                    {isLocked ? 'LOCKED' : `SECTOR 0${levelNum}`}
                                </div>
                                <div className="font-mono text-xs opacity-70">
                                    {isLocked ? 'ACCESS DENIED' : 'READY FOR DEPLOYMENT'}
                                </div>
                            </button>
                        );
                    })}
                </div>
                <button 
                  onClick={() => setGameState(GameState.MENU)}
                  className="mt-8 px-6 py-2 border border-gray-600 text-gray-400 hover:text-white font-mono text-sm"
                >
                  &lt; RETURN TO ROOT
                </button>
            </div>
         </div>
      )}

      {/* Pause / Settings Menu (Shared) */}
      {(gameState === GameState.PAUSED || showSettings) && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 z-50 backdrop-blur-sm pointer-events-auto">
             <div className="bg-black/90 border border-sky-500 p-8 w-96 transform skew-x-[-2deg]">
                <h2 className="text-3xl font-display text-sky-400 mb-6">
                    {gameState === GameState.PAUSED ? 'SYSTEM PAUSED' : 'SYSTEM CONFIG'}
                </h2>
                
                <div className="space-y-4 font-mono">
                    <div>
                        <div className="flex justify-between mb-1">
                            <label className="text-gray-400 text-sm">AUDIO VOLUME</label>
                            <span className="text-sky-500 text-xs">{Math.round(settings.masterVolume * 100)}%</span>
                        </div>
                        <input 
                            type="range" min="0" max="1" step="0.1" 
                            value={settings.masterVolume}
                            onChange={(e) => updateSettings({ masterVolume: parseFloat(e.target.value) })}
                            className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-sky-500"
                        />
                    </div>
                    <div>
                        <div className="flex justify-between mb-1">
                            <label className="text-gray-400 text-sm">LOOK SENSITIVITY</label>
                            <span className="text-sky-500 text-xs">{(settings.mouseSensitivity * 1000).toFixed(1)}</span>
                        </div>
                        <input 
                            type="range" min="0.0005" max="0.005" step="0.0001" 
                            value={settings.mouseSensitivity}
                            onChange={(e) => updateSettings({ mouseSensitivity: parseFloat(e.target.value) })}
                            className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-sky-500"
                        />
                    </div>
                    <div>
                        <div className="flex justify-between mb-1">
                            <label className="text-gray-400 text-sm">MOVEMENT SPEED</label>
                            <span className="text-sky-500 text-xs">{Math.round(settings.movementSpeedMultiplier * 100)}%</span>
                        </div>
                        <input 
                            type="range" min="0.5" max="1.5" step="0.1" 
                            value={settings.movementSpeedMultiplier}
                            onChange={(e) => updateSettings({ movementSpeedMultiplier: parseFloat(e.target.value) })}
                            className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-sky-500"
                        />
                    </div>
                    <div>
                        <div className="flex justify-between mb-1">
                            <label className="text-gray-400 text-sm">FIELD OF VIEW</label>
                            <span className="text-sky-500 text-xs">{Math.round(settings.fov * 100)}</span>
                        </div>
                        <input 
                            type="range" min="0.5" max="1.0" step="0.01" 
                            value={settings.fov}
                            onChange={(e) => updateSettings({ fov: parseFloat(e.target.value) })}
                            className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-sky-500"
                        />
                    </div>
                    <div>
                        <div className="flex justify-between mb-1">
                            <label className="text-gray-400 text-sm">RENDER QUALITY</label>
                            <span className="text-sky-500 text-xs">{settings.renderScale === 1 ? 'ULTRA' : (settings.renderScale <= 2 ? 'HIGH' : 'LOW')}</span>
                        </div>
                        <input 
                            type="range" min="1" max="4" step="0.5" 
                            value={settings.renderScale}
                            onChange={(e) => updateSettings({ renderScale: parseFloat(e.target.value) })}
                            className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-sky-500"
                        />
                        <div className="text-right text-xs text-gray-500 mt-1">LOWER IS BETTER</div>
                    </div>
                </div>

                <div className="mt-8 flex flex-col gap-3">
                    {gameState === GameState.PAUSED ? (
                        <>
                            <button onClick={resumeGame} className="py-2 border border-sky-500 text-sky-400 hover:bg-sky-500 hover:text-black transition-colors font-display">RESUME</button>
                            <button onClick={quitToMenu} className="py-2 border border-red-500 text-red-500 hover:bg-red-500 hover:text-black transition-colors font-display">ABORT MISSION</button>
                        </>
                    ) : (
                        <button onClick={() => setShowSettings(false)} className="py-2 border border-sky-500 text-sky-400 hover:bg-sky-500 hover:text-black transition-colors font-display">BACK</button>
                    )}
                </div>
             </div>
        </div>
      )}

      {gameState === GameState.GAME_OVER && (
        <div className="absolute inset-0 flex items-center justify-center bg-red-900/40 z-[100] cursor-auto">
           <div className="text-center pointer-events-auto bg-black/80 p-10 border border-red-500 backdrop-blur-md">
             <h1 className="text-6xl font-display text-red-500 mb-4 tracking-widest animate-pulse">CRITICAL FAILURE</h1>
             <p className="font-mono text-white mb-8">SIGNAL LOST. OPERATIVE KIA.</p>
             <button 
                onClick={quickRestart}
                className="px-8 py-3 border border-red-500 text-red-500 hover:bg-red-500 hover:text-black font-display pointer-events-auto transition-colors"
              >
                REBOOT SYSTEM
              </button>
           </div>
        </div>
      )}
    </div>
  );
};

export default App;