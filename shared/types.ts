export type WeaponId = 'br' | 'magnum' | 'plasma' | 'rail' | 'sword';
export type MapId = 'station04' | 'monolith' | 'citadel';
export type GameMode = 'slayer' | 'team_slayer' | 'koth';
export type TeamId = 'red' | 'blue' | 'ffa';
export type Difficulty = 'normal' | 'heroic' | 'legendary';
export type AppScreen = 'menu' | 'history' | 'multiplayer' | 'playing';
export type PlayMode = 'history' | 'multiplayer' | 'splitscreen';
export type ControllerLayout = 'default' | 'bumper_jumper';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'floor' | 'platform' | 'wall' | 'pillar' | 'crate' | 'bridge' | 'ramp' | 'barrier' | 'arch' | 'bevel';
  tint?: 'primary' | 'secondary' | 'accent' | 'trim' | 'glass';
  /** For ramps: direction axis that ascends */
  rampDir?: 'px' | 'nx' | 'pz' | 'nz';
}

export interface JumpPad {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface WeaponPickupDef {
  id: string;
  weapon: WeaponId;
  x: number;
  y: number;
  z: number;
  respawnSec: number;
}

export interface MapTheme {
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fogColor: string;
  fogDensity: number;
  keyColor: string;
  keyIntensity: number;
  keyDir: Vec3;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  ringColor: string;
  ringGlow: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  trimColor: string;
  surfaceStyle: 'station' | 'monolith' | 'citadel';
  starDensity: number;
  outdoor: boolean;
}

export interface MapDef {
  id: MapId;
  name: string;
  subtitle: string;
  previewImage: string;
  boundsHalf: number;
  blocks: AABB[];
  jumpPads: JumpPad[];
  spawns: Vec3[];
  redSpawns: Vec3[];
  blueSpawns: Vec3[];
  hillZone: { x: number; y: number; z: number; radius: number };
  weaponPickups: WeaponPickupDef[];
  theme: MapTheme;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  role: string;
  damage: number;
  headshotMult: number;
  shieldMult: number;
  burstCount: number;
  burstDelayMs: number;
  fireCooldownMs: number;
  magSize: number;
  reserveMax: number;
  reloadMs: number;
  spreadRad: number;
  range: number;
  zoomFov: number;
  projectileSpeed: number;
  isHeatBased: boolean;
  isMelee: boolean;
  tracerColor: string;
  lungeRange?: number;
  hitscan: boolean;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vy: number;
  vz: number;
  weapon: WeaponId;
  shield: number;
  health: number;
  alive: boolean;
  crouching: boolean;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  color: string;
  firingSeq: number;
  damagedAt: number;
  respawnAt: number;
}

export interface PickupState {
  id: string;
  weapon: WeaponId;
  available: boolean;
  respawnAt: number;
}

export interface KillFeedItem {
  id: string;
  killer: string;
  victim: string;
  weapon: WeaponId | 'grenade' | 'melee';
  headshot: boolean;
  timestamp: number;
}

export interface RoomSummary {
  code: string;
  name: string;
  mapId: MapId;
  mode: GameMode;
  playerCount: number;
  maxPlayers: number;
  status: 'lobby' | 'active' | 'ended';
}

export interface RoomSnapshot {
  code: string;
  name: string;
  mapId: MapId;
  mode: GameMode;
  scoreLimit: number;
  status: 'lobby' | 'active' | 'ended';
  winner: string | null;
  timeRemainingSec: number;
  redScore: number;
  blueScore: number;
  hillOwner: string | null;
  hillTeam: TeamId | null;
  hillProgress: number;
  players: RemotePlayerState[];
  pickups: PickupState[];
  killFeed: KillFeedItem[];
}

export interface RadarBlip {
  dx: number;
  dz: number;
  kind: 'enemy' | 'ally' | 'objective' | 'pickup';
}

export interface PlayerHudState {
  playerIndex: number;
  health: number;
  maxHealth: number;
  shield: number;
  maxShield: number;
  shieldBroken: boolean;
  shieldRecharging: boolean;
  weapon: WeaponId;
  secondaryWeapon: WeaponId;
  mag: number;
  reserve: number;
  heat: number;
  overheated: boolean;
  reloading: boolean;
  grenades: number;
  zoomLevel: number;
  spreadFactor: number;
  hitmarker: 'none' | 'normal' | 'headshot' | 'kill';
  hitmarkerSeq: number;
  aimAssistLocked: boolean;
  damageDirRad: number | null;
  damageFlashSeq: number;
  medal: string | null;
  medalSeq: number;
  alive: boolean;
  respawnSec: number;
  radarBlips: RadarBlip[];
  kills: number;
  deaths: number;
  score: number;
  interactPrompt: string | null;
  usingController: boolean;
  controllerLabel: string;
}

export interface CampaignHudInfo {
  chapterId: number;
  chapterTitle: string;
  objectiveText: string;
  objectiveProgress: number;
  objectiveTotal: number;
  enemiesRemaining: number;
  waveIndex: number;
  totalWaves: number;
  elapsedSec: number;
  difficulty: Difficulty;
  commsLine: string | null;
  commsSpeaker: string | null;
  completed: boolean;
  failed: boolean;
}

export interface HudSnapshot {
  playMode: PlayMode;
  pointerLocked: boolean;
  paused: boolean;
  players: PlayerHudState[];
  campaign: CampaignHudInfo | null;
  multiplayer: {
    roomCode: string;
    mode: GameMode;
    redScore: number;
    blueScore: number;
    scoreLimit: number;
    timeRemainingSec: number;
    hillOwner: string | null;
    killFeed: KillFeedItem[];
    leaderboard: RemotePlayerState[];
    winner: string | null;
    connected: boolean;
    localPlayerId: string | null;
  } | null;
  splitScreen: {
    p1Kills: number;
    p2Kills: number;
    scoreLimit: number;
    winner: string | null;
    killFeed: KillFeedItem[];
  } | null;
}

export interface CampaignRecord {
  completed: boolean;
  bestTimeSec: number | null;
  bestScore: number;
  bestDifficulty: Difficulty | null;
}

export interface GamepadSettings {
  deadzone: number;
  sensitivityX: number;
  sensitivityY: number;
  invertY: boolean;
  layout: ControllerLayout;
  vibration: boolean;
  p1Slot: number;
  p2Slot: number;
}

export type ClientWsMessage =
  | { type: 'lobby:list' }
  | { type: 'room:create'; name: string; mapId: MapId; mode: GameMode; playerName: string }
  | { type: 'room:join'; code: string; playerName: string }
  | { type: 'room:leave' }
  | { type: 'room:rematch' }
  | {
      type: 'player:state';
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      vx: number;
      vy: number;
      vz: number;
      weapon: WeaponId;
      crouching: boolean;
    }
  | {
      type: 'player:fire';
      weapon: WeaponId;
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
      targetId?: string;
      headshot?: boolean;
    }
  | { type: 'player:melee'; targetId: string }
  | { type: 'player:grenade'; ox: number; oy: number; oz: number; vx: number; vy: number; vz: number }
  | { type: 'pickup:claim'; pickupId: string };

export type ServerWsMessage =
  | { type: 'connected'; playerId: string }
  | { type: 'lobby:rooms'; rooms: RoomSummary[] }
  | { type: 'room:joined'; code: string; playerId: string; snapshot: RoomSnapshot }
  | { type: 'room:state'; snapshot: RoomSnapshot }
  | {
      type: 'event:shot';
      playerId: string;
      weapon: WeaponId;
      ox: number;
      oy: number;
      oz: number;
      tx: number;
      ty: number;
      tz: number;
    }
  | {
      type: 'event:grenade';
      playerId: string;
      x: number;
      y: number;
      z: number;
    }
  | {
      type: 'event:hit';
      attackerId: string;
      victimId: string;
      headshot: boolean;
      killed: boolean;
      damage: number;
      dirRad?: number;
    }
  | { type: 'error'; message: string };
