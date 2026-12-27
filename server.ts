import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { MAPS, lineOfSightDistance } from './shared/maps';
import { WEAPONS } from './shared/weapons';
import type {
  ClientWsMessage,
  GameMode,
  KillFeedItem,
  MapId,
  PickupState,
  RemotePlayerState,
  RoomSnapshot,
  RoomSummary,
  ServerWsMessage,
  TeamId,
  WeaponId,
} from './shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_ROOM_PLAYERS = 8;
const MATCH_DURATION_SEC = 420;
const SHIELD_MAX = 100;
const HEALTH_MAX = 70;
const SHIELD_RECHARGE_DELAY_MS = 3800;
const SHIELD_RECHARGE_RATE = 42; // per sec
const RESPAWN_MS = 3000;

interface ServerPlayer extends RemotePlayerState {
  ws: WebSocket;
  lastFireAt: number;
  lastMeleeAt: number;
  lastGrenadeAt: number;
  roomCode: string | null;
}

interface PendingGrenade {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  explodeAt: number;
}

interface Room {
  code: string;
  name: string;
  mapId: MapId;
  mode: GameMode;
  scoreLimit: number;
  status: 'lobby' | 'active' | 'ended';
  winner: string | null;
  startedAt: number;
  endsAt: number;
  redScore: number;
  blueScore: number;
  hillOwner: string | null;
  hillTeam: TeamId | null;
  hillProgress: number;
  players: Map<string, ServerPlayer>;
  pickups: Map<string, PickupState>;
  killFeed: KillFeedItem[];
  grenades: PendingGrenade[];
  lastTickAt: number;
}

const rooms = new Map<string, Room>();
const clients = new Map<string, { ws: WebSocket; id: string; roomCode: string | null }>();

const PLAYER_COLORS = ['#38bdf8', '#f59e0b', '#34d399', '#fb7185', '#a78bfa', '#facc15', '#2dd4bf', '#f97316'];

function genId(len = 8): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function genRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!rooms.has(code)) return code;
  }
  return genId(4).toUpperCase();
}

function sanitizeText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[^\w\s\-'.]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function isValidMapId(m: unknown): m is MapId {
  return m === 'station04' || m === 'monolith' || m === 'citadel';
}

function isValidMode(m: unknown): m is GameMode {
  return m === 'slayer' || m === 'team_slayer' || m === 'koth';
}

function isValidWeapon(w: unknown): w is WeaponId {
  return w === 'br' || w === 'magnum' || w === 'plasma' || w === 'rail' || w === 'sword';
}

function send(ws: WebSocket, msg: ServerWsMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoom(room: Room, msg: ServerWsMessage): void {
  const payload = JSON.stringify(msg);
  room.players.forEach((p) => {
    if (p.ws.readyState === WebSocket.OPEN) p.ws.send(payload);
  });
}

function getLobbySummaries(): RoomSummary[] {
  const list: RoomSummary[] = [];
  rooms.forEach((room) => {
    list.push({
      code: room.code,
      name: room.name,
      mapId: room.mapId,
      mode: room.mode,
      playerCount: room.players.size,
      maxPlayers: MAX_ROOM_PLAYERS,
      status: room.status,
    });
  });
  return list.sort((a, b) => b.playerCount - a.playerCount);
}

function broadcastLobbyList(): void {
  const roomsList = getLobbySummaries();
  const payload = JSON.stringify({ type: 'lobby:rooms', rooms: roomsList } satisfies ServerWsMessage);
  clients.forEach((c) => {
    if (!c.roomCode && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  });
}

function pickSpawn(room: Room, team: TeamId): { x: number; y: number; z: number } {
  const map = MAPS[room.mapId];
  const pool =
    room.mode === 'team_slayer' && team === 'red'
      ? map.redSpawns
      : room.mode === 'team_slayer' && team === 'blue'
      ? map.blueSpawns
      : map.spawns;

  let best = pool[0];
  let bestDistSq = -1;
  for (const sp of pool) {
    let minD = Infinity;
    room.players.forEach((other) => {
      if (!other.alive) return;
      const dx = other.x - sp.x;
      const dz = other.z - sp.z;
      const d = dx * dx + dz * dz;
      if (d < minD) minD = d;
    });
    if (minD === Infinity) return sp;
    if (minD > bestDistSq) {
      bestDistSq = minD;
      best = sp;
    }
  }
  return best;
}

function serializePlayer(p: ServerPlayer): RemotePlayerState {
  return {
    id: p.id,
    name: p.name,
    team: p.team,
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw,
    pitch: p.pitch,
    vx: p.vx,
    vy: p.vy,
    vz: p.vz,
    weapon: p.weapon,
    shield: p.shield,
    health: p.health,
    alive: p.alive,
    crouching: p.crouching,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    score: p.score,
    color: p.color,
    firingSeq: p.firingSeq,
    damagedAt: p.damagedAt,
    respawnAt: p.respawnAt,
  };
}

function buildSnapshot(room: Room): RoomSnapshot {
  const now = Date.now();
  return {
    code: room.code,
    name: room.name,
    mapId: room.mapId,
    mode: room.mode,
    scoreLimit: room.scoreLimit,
    status: room.status,
    winner: room.winner,
    timeRemainingSec: Math.max(0, Math.round((room.endsAt - now) / 1000)),
    redScore: room.redScore,
    blueScore: room.blueScore,
    hillOwner: room.hillOwner,
    hillTeam: room.hillTeam,
    hillProgress: room.hillProgress,
    players: Array.from(room.players.values()).map(serializePlayer),
    pickups: Array.from(room.pickups.values()),
    killFeed: room.killFeed.slice(-6),
  };
}

function createRoom(name: string, mapId: MapId, mode: GameMode): Room {
  const code = genRoomCode();
  const map = MAPS[mapId];
  const now = Date.now();
  const pickups = new Map<string, PickupState>();
  for (const pk of map.weaponPickups) {
    pickups.set(pk.id, {
      id: pk.id,
      weapon: pk.weapon,
      available: true,
      respawnAt: 0,
    });
  }
  const scoreLimit = mode === 'team_slayer' ? 25 : mode === 'koth' ? 100 : 15;
  const room: Room = {
    code,
    name,
    mapId,
    mode,
    scoreLimit,
    status: 'active',
    winner: null,
    startedAt: now,
    endsAt: now + MATCH_DURATION_SEC * 1000,
    redScore: 0,
    blueScore: 0,
    hillOwner: null,
    hillTeam: null,
    hillProgress: 0,
    players: new Map(),
    pickups,
    killFeed: [],
    grenades: [],
    lastTickAt: now,
  };
  rooms.set(code, room);
  return room;
}

function pushKillFeed(room: Room, killer: string, victim: string, weapon: WeaponId | 'grenade' | 'melee', headshot: boolean): void {
  room.killFeed.push({
    id: genId(6),
    killer,
    victim,
    weapon,
    headshot,
    timestamp: Date.now(),
  });
  if (room.killFeed.length > 10) room.killFeed.shift();
}

function checkMatchWinner(room: Room): void {
  if (room.status === 'ended') return;
  if (room.mode === 'team_slayer') {
    if (room.redScore >= room.scoreLimit) {
      room.status = 'ended';
      room.winner = 'Red Team';
    } else if (room.blueScore >= room.scoreLimit) {
      room.status = 'ended';
      room.winner = 'Blue Team';
    }
  } else {
    for (const p of room.players.values()) {
      const metric = room.mode === 'koth' ? p.score : p.kills;
      if (metric >= room.scoreLimit) {
        room.status = 'ended';
        room.winner = p.name;
        return;
      }
    }
  }
}

function applyDamage(
  room: Room,
  attacker: ServerPlayer,
  victim: ServerPlayer,
  rawDamage: number,
  weapon: WeaponId | 'grenade' | 'melee',
  headshot: boolean
): void {
  if (room.status !== 'active' || !victim.alive) return;
  if (attacker.id !== victim.id && room.mode === 'team_slayer' && attacker.team === victim.team) {
    return; // Friendly fire off in Team Slayer
  }
  const now = Date.now();
  let remaining = rawDamage;
  const shieldMult = weapon === 'grenade' || weapon === 'melee' ? 1.15 : WEAPONS[weapon].shieldMult;

  if (victim.shield > 0) {
    const shieldDmg = remaining * shieldMult;
    if (shieldDmg >= victim.shield) {
      const leftoverRatio = (shieldDmg - victim.shield) / shieldDmg;
      victim.shield = 0;
      remaining = rawDamage * leftoverRatio;
    } else {
      victim.shield -= shieldDmg;
      remaining = 0;
    }
  }

  if (remaining > 0) {
    const mult = headshot && weapon !== 'grenade' && weapon !== 'melee' ? WEAPONS[weapon].headshotMult : 1;
    victim.health -= remaining * mult;
  }
  victim.damagedAt = now;

  let killed = false;
  if (victim.health <= 0) {
    killed = true;
    victim.health = 0;
    victim.shield = 0;
    victim.alive = false;
    victim.deaths += 1;
    victim.respawnAt = now + RESPAWN_MS;

    if (attacker.id !== victim.id) {
      attacker.kills += 1;
      if (room.mode === 'slayer') attacker.score += 1;
      if (room.mode === 'team_slayer') {
        if (attacker.team === 'red') room.redScore += 1;
        else if (attacker.team === 'blue') room.blueScore += 1;
      }
      pushKillFeed(room, attacker.name, victim.name, weapon, headshot);
    } else {
      pushKillFeed(room, victim.name, victim.name, weapon, false);
    }
    checkMatchWinner(room);
  }

  const dirRad = Math.atan2(attacker.x - victim.x, attacker.z - victim.z);
  broadcastRoom(room, {
    type: 'event:hit',
    attackerId: attacker.id,
    victimId: victim.id,
    headshot,
    killed,
    damage: rawDamage,
    dirRad,
  });
}

function removePlayerFromRoom(playerId: string): void {
  const client = clients.get(playerId);
  if (!client || !client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;
  room.players.delete(playerId);
  if (room.players.size === 0) {
    rooms.delete(room.code);
  } else {
    broadcastRoom(room, { type: 'room:state', snapshot: buildSnapshot(room) });
  }
  broadcastLobbyList();
}

function joinRoom(playerId: string, ws: WebSocket, room: Room, rawName: string): void {
  removePlayerFromRoom(playerId);
  if (room.players.size >= MAX_ROOM_PLAYERS) {
    send(ws, { type: 'error', message: 'Room is full (8/8 players).' });
    return;
  }

  let redCount = 0;
  let blueCount = 0;
  room.players.forEach((p) => {
    if (p.team === 'red') redCount++;
    else if (p.team === 'blue') blueCount++;
  });
  const team: TeamId = room.mode === 'team_slayer' ? (redCount <= blueCount ? 'red' : 'blue') : 'ffa';
  const sp = pickSpawn(room, team);
  const color =
    team === 'red'
      ? '#ef4444'
      : team === 'blue'
      ? '#38bdf8'
      : PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];

  const player: ServerPlayer = {
    id: playerId,
    ws,
    roomCode: room.code,
    name: sanitizeText(rawName, `Spartan ${playerId.slice(0, 3).toUpperCase()}`, 18),
    team,
    x: sp.x,
    y: sp.y,
    z: sp.z,
    yaw: 0,
    pitch: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    weapon: 'br',
    shield: SHIELD_MAX,
    health: HEALTH_MAX,
    alive: true,
    crouching: false,
    kills: 0,
    deaths: 0,
    assists: 0,
    score: 0,
    color,
    firingSeq: 0,
    damagedAt: 0,
    respawnAt: 0,
    lastFireAt: 0,
    lastMeleeAt: 0,
    lastGrenadeAt: 0,
  };

  room.players.set(playerId, player);
  const c = clients.get(playerId);
  if (c) c.roomCode = room.code;

  const snap = buildSnapshot(room);
  send(ws, { type: 'room:joined', code: room.code, playerId, snapshot: snap });
  broadcastRoom(room, { type: 'room:state', snapshot: snap });
  broadcastLobbyList();
}

function resetRoomMatch(room: Room): void {
  const now = Date.now();
  room.status = 'active';
  room.winner = null;
  room.startedAt = now;
  room.endsAt = now + MATCH_DURATION_SEC * 1000;
  room.redScore = 0;
  room.blueScore = 0;
  room.hillOwner = null;
  room.hillTeam = null;
  room.hillProgress = 0;
  room.killFeed = [];
  room.grenades = [];
  room.pickups.forEach((pk) => {
    pk.available = true;
    pk.respawnAt = 0;
  });
  room.players.forEach((p) => {
    const sp = pickSpawn(room, p.team);
    p.x = sp.x;
    p.y = sp.y;
    p.z = sp.z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.shield = SHIELD_MAX;
    p.health = HEALTH_MAX;
    p.alive = true;
    p.kills = 0;
    p.deaths = 0;
    p.assists = 0;
    p.score = 0;
    p.weapon = 'br';
  });
  broadcastRoom(room, { type: 'room:state', snapshot: buildSnapshot(room) });
}

function tickRooms(): void {
  const now = Date.now();
  rooms.forEach((room) => {
    const dt = Math.min(0.1, (now - room.lastTickAt) / 1000);
    room.lastTickAt = now;
    if (room.players.size === 0) return;

    const map = MAPS[room.mapId];

    // Time limit check
    if (room.status === 'active' && now >= room.endsAt) {
      room.status = 'ended';
      if (room.mode === 'team_slayer') {
        room.winner = room.redScore > room.blueScore ? 'Red Team' : room.blueScore > room.redScore ? 'Blue Team' : 'Draw';
      } else {
        let best: ServerPlayer | null = null;
        room.players.forEach((p) => {
          const val = room.mode === 'koth' ? p.score : p.kills;
          if (!best || val > (room.mode === 'koth' ? best.score : best.kills)) best = p;
        });
        room.winner = best ? (best as ServerPlayer).name : 'Draw';
      }
    }

    // Update pickups
    room.pickups.forEach((pk) => {
      if (!pk.available && now >= pk.respawnAt) {
        pk.available = true;
      }
    });

    // Update players: respawn & shield recharge
    const hillContenders: ServerPlayer[] = [];
    room.players.forEach((p) => {
      if (!p.alive && now >= p.respawnAt) {
        const sp = pickSpawn(room, p.team);
        p.x = sp.x;
        p.y = sp.y;
        p.z = sp.z;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.shield = SHIELD_MAX;
        p.health = HEALTH_MAX;
        p.alive = true;
        p.weapon = 'br';
      } else if (p.alive) {
        if (p.shield < SHIELD_MAX && now - p.damagedAt >= SHIELD_RECHARGE_DELAY_MS) {
          p.shield = Math.min(SHIELD_MAX, p.shield + SHIELD_RECHARGE_RATE * dt);
        }
        if (room.mode === 'koth') {
          const dx = p.x - map.hillZone.x;
          const dz = p.z - map.hillZone.z;
          const dy = Math.abs(p.y - map.hillZone.y);
          if (dx * dx + dz * dz <= map.hillZone.radius * map.hillZone.radius && dy < 3.0) {
            hillContenders.push(p);
          }
        }
      }
    });

    // King of the Hill scoring
    if (room.mode === 'koth' && room.status === 'active') {
      if (hillContenders.length === 1) {
        const holder = hillContenders[0];
        room.hillOwner = holder.name;
        room.hillTeam = holder.team;
        room.hillProgress += dt * 4.5;
        if (room.hillProgress >= 1) {
          const pts = Math.floor(room.hillProgress);
          holder.score += pts;
          room.hillProgress -= pts;
          checkMatchWinner(room);
        }
      } else if (hillContenders.length > 1) {
        room.hillOwner = 'Contested';
        room.hillTeam = null;
      } else {
        room.hillOwner = null;
        room.hillTeam = null;
      }
    }

    // Grenade detonation queue
    for (let i = room.grenades.length - 1; i >= 0; i--) {
      const g = room.grenades[i];
      g.vy -= 21 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      if (g.y < 0.2) {
        g.y = 0.2;
        g.vy = Math.abs(g.vy) * 0.35;
        g.vx *= 0.65;
        g.vz *= 0.65;
      }
      if (now >= g.explodeAt) {
        room.grenades.splice(i, 1);
        const owner = room.players.get(g.ownerId);
        broadcastRoom(room, { type: 'event:grenade', playerId: g.ownerId, x: g.x, y: g.y, z: g.z });
        if (owner) {
          room.players.forEach((victim) => {
            if (!victim.alive) return;
            const dx = victim.x - g.x;
            const dy = victim.y + 0.9 - g.y;
            const dz = victim.z - g.z;
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            const blastRadius = 7.5;
            if (dist < blastRadius) {
              const falloff = 1 - dist / blastRadius;
              applyDamage(room, owner, victim, 155 * falloff, 'grenade', false);
            }
          });
        }
      }
    }

    broadcastRoom(room, { type: 'room:state', snapshot: buildSnapshot(room) });
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, players: clients.size });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getLobbySummaries() });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const prodRoot = fs.existsSync(path.join(__dirname, 'index.html'))
    ? __dirname
    : path.join(__dirname, 'dist');

  if (isProd && fs.existsSync(path.join(prodRoot, 'index.html'))) {
    app.use(express.static(prodRoot));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(prodRoot, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const playerId = genId(10);
    clients.set(playerId, { ws, id: playerId, roomCode: null });
    send(ws, { type: 'connected', playerId });
    send(ws, { type: 'lobby:rooms', rooms: getLobbySummaries() });

    ws.on('message', (raw) => {
      let msg: ClientWsMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientWsMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      const client = clients.get(playerId);
      if (!client) return;

      switch (msg.type) {
        case 'lobby:list': {
          send(ws, { type: 'lobby:rooms', rooms: getLobbySummaries() });
          break;
        }
        case 'room:create': {
          const mapId = isValidMapId(msg.mapId) ? msg.mapId : 'station04';
          const mode = isValidMode(msg.mode) ? msg.mode : 'slayer';
          const roomName = sanitizeText(msg.name, `${MAPS[mapId].name} Match`, 28);
          const room = createRoom(roomName, mapId, mode);
          joinRoom(playerId, ws, room, msg.playerName);
          break;
        }
        case 'room:join': {
          const code = String(msg.code || '').toUpperCase().trim();
          const room = rooms.get(code);
          if (!room) {
            send(ws, { type: 'error', message: `Room ${code || '?'} not found.` });
            return;
          }
          joinRoom(playerId, ws, room, msg.playerName);
          break;
        }
        case 'room:leave': {
          removePlayerFromRoom(playerId);
          send(ws, { type: 'lobby:rooms', rooms: getLobbySummaries() });
          break;
        }
        case 'room:rematch': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room) return;
          resetRoomMatch(room);
          break;
        }
        case 'player:state': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          const p = room?.players.get(playerId);
          if (!p || !p.alive) return;
          const lim = MAPS[room!.mapId].boundsHalf + 1;
          p.x = Math.max(-lim, Math.min(lim, Number(msg.x) || 0));
          p.y = Math.max(-2, Math.min(35, Number(msg.y) || 0));
          p.z = Math.max(-lim, Math.min(lim, Number(msg.z) || 0));
          p.yaw = Number(msg.yaw) || 0;
          p.pitch = Math.max(-1.55, Math.min(1.55, Number(msg.pitch) || 0));
          p.vx = Number(msg.vx) || 0;
          p.vy = Number(msg.vy) || 0;
          p.vz = Number(msg.vz) || 0;
          if (isValidWeapon(msg.weapon)) p.weapon = msg.weapon;
          p.crouching = Boolean(msg.crouching);
          break;
        }
        case 'player:fire': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          const p = room?.players.get(playerId);
          if (!room || !p || !p.alive || room.status !== 'active') return;
          const weapon = isValidWeapon(msg.weapon) ? msg.weapon : p.weapon;
          const def = WEAPONS[weapon];
          const now = Date.now();
          if (now - p.lastFireAt < def.fireCooldownMs * 0.65) return;
          p.lastFireAt = now;
          p.firingSeq += 1;

          const ox = Number(msg.ox) || p.x;
          const oy = Number(msg.oy) || p.y + 1.5;
          const oz = Number(msg.oz) || p.z;
          const dx = Number(msg.dx) || 0;
          const dy = Number(msg.dy) || 0;
          const dz = Number(msg.dz) || -1;
          const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          const ndx = dx / len;
          const ndy = dy / len;
          const ndz = dz / len;

          const map = MAPS[room.mapId];
          const wallDist = lineOfSightDistance(map, ox, oy, oz, ndx, ndy, ndz, def.range);

          // Broadcast visual tracer
          broadcastRoom(room, {
            type: 'event:shot',
            playerId,
            weapon,
            ox,
            oy,
            oz,
            tx: ox + ndx * wallDist,
            ty: oy + ndy * wallDist,
            tz: oz + ndz * wallDist,
          });

          if (msg.targetId && room.players.has(msg.targetId)) {
            const victim = room.players.get(msg.targetId)!;
            if (victim.alive && victim.id !== p.id) {
              const vx = victim.x - ox;
              const vy = victim.y + 1.0 - oy;
              const vz = victim.z - oz;
              const dist = Math.sqrt(vx * vx + vy * vy + vz * vz);
              if (dist <= wallDist + 1.8 && dist <= def.range + 2) {
                const dmg = def.burstCount > 1 ? def.damage * def.burstCount : def.damage;
                applyDamage(room, p, victim, dmg, weapon, Boolean(msg.headshot));
              }
            }
          }
          break;
        }
        case 'player:melee': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          const p = room?.players.get(playerId);
          if (!room || !p || !p.alive || room.status !== 'active') return;
          const now = Date.now();
          if (now - p.lastMeleeAt < 450) return;
          p.lastMeleeAt = now;
          const victim = room.players.get(msg.targetId);
          if (!victim || !victim.alive || victim.id === p.id) return;
          const dx = victim.x - p.x;
          const dy = victim.y - p.y;
          const dz = victim.z - p.z;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const maxRange = p.weapon === 'sword' ? 8.2 : 4.2;
          if (dist <= maxRange) {
            applyDamage(room, p, victim, p.weapon === 'sword' ? 180 : 68, p.weapon === 'sword' ? 'sword' : 'melee', false);
          }
          break;
        }
        case 'player:grenade': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          const p = room?.players.get(playerId);
          if (!room || !p || !p.alive || room.status !== 'active') return;
          const now = Date.now();
          if (now - p.lastGrenadeAt < 750) return;
          p.lastGrenadeAt = now;
          room.grenades.push({
            id: genId(6),
            ownerId: playerId,
            x: Number(msg.ox) || p.x,
            y: Number(msg.oy) || p.y + 1.4,
            z: Number(msg.oz) || p.z,
            vx: Number(msg.vx) || 0,
            vy: Number(msg.vy) || 4,
            vz: Number(msg.vz) || 0,
            explodeAt: now + 1450,
          });
          break;
        }
        case 'pickup:claim': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          const p = room?.players.get(playerId);
          if (!room || !p || !p.alive) return;
          const pk = room.pickups.get(msg.pickupId);
          if (!pk || !pk.available) return;
          const def = MAPS[room.mapId].weaponPickups.find((w) => w.id === msg.pickupId);
          if (!def) return;
          const dx = p.x - def.x;
          const dz = p.z - def.z;
          if (dx * dx + dz * dz < 16) {
            pk.available = false;
            pk.respawnAt = Date.now() + def.respawnSec * 1000;
            p.weapon = def.weapon;
          }
          break;
        }
      }
    });

    ws.on('close', () => {
      removePlayerFromRoom(playerId);
      clients.delete(playerId);
    });
  });

  // Authoritative 20Hz simulation loop
  setInterval(tickRooms, 50);

  void isProd;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RINGFALL server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
