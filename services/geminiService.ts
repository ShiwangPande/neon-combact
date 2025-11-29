import { MissionIntel } from "../types";

const MISSION_PREFIXES = ["OPERATION", "PROTOCOL", "SECTOR", "INITIATIVE", "PROJECT"];
const MISSION_SUFFIXES = ["FALLOUT", "ZERO", "BLACKOUT", "CATALYST", "OMEGA", "ECLIPSE", "STORM"];
const OBJECTIVES = [
  "ELIMINATE ALL HOSTILES",
  "SECURE DATA TERMINALS",
  "NEUTRALIZE SECURITY FORCE",
  "UPLOAD VIRUS PAYLOAD",
  "EXTRACT VALUABLE ASSET"
];

const BRIEFINGS = [
  "Tactical assessment indicates high hostile density. Corporate security grid is active. Proceed with extreme caution.",
  "Neural link established. We are detecting multiple bio-signatures in the sector. Your primary goal is total clearance.",
  "System infiltration successful. Local automated defenses have been triggered. Eliminate opposition to secure the area.",
  "This sector is a critical data hub. Enemy forces are fortified and expecting resistance. Do not fail.",
  "Intercepted comms suggest a heavy trooper presence. Check your corners and watch your ammo counter."
];

export const getMissionIntel = async (): Promise<MissionIntel> => {
  // Simulate a brief "decryption" delay for effect
  await new Promise(resolve => setTimeout(resolve, 800));

  const prefix = MISSION_PREFIXES[Math.floor(Math.random() * MISSION_PREFIXES.length)];
  const suffix = MISSION_SUFFIXES[Math.floor(Math.random() * MISSION_SUFFIXES.length)];
  const title = `${prefix}: ${suffix}`;
  
  const objective = OBJECTIVES[Math.floor(Math.random() * OBJECTIVES.length)];
  const briefing = BRIEFINGS[Math.floor(Math.random() * BRIEFINGS.length)];

  return {
    title,
    briefing,
    objective
  };
};