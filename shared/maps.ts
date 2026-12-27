import type { AABB, MapDef, MapId } from './types';

function rampHeightAt(b: AABB, x: number, z: number): number | null {
  if (
    x < b.x - b.w / 2 ||
    x > b.x + b.w / 2 ||
    z < b.z - b.d / 2 ||
    z > b.z + b.d / 2
  ) {
    return null;
  }
  const tX = (x - (b.x - b.w / 2)) / b.w;
  const tZ = (z - (b.z - b.d / 2)) / b.d;
  let t = 0;
  switch (b.rampDir) {
    case 'px': t = tX; break;
    case 'nx': t = 1 - tX; break;
    case 'pz': t = tZ; break;
    case 'nz': t = 1 - tZ; break;
    default: t = tX;
  }
  return b.y + Math.max(0, Math.min(1, t)) * b.h;
}

/** Deterministic ground height helper shared by client physics & server validation */
export function getSurfaceHeightAt(map: MapDef, x: number, z: number, footY: number): number {
  let highest = 0;
  for (let i = 0; i < map.blocks.length; i++) {
    const b = map.blocks[i];
    if (b.kind === 'ramp') {
      const rh = rampHeightAt(b, x, z);
      if (rh !== null && rh <= footY + 1.15 && rh > highest) {
        highest = rh;
      }
      continue;
    }
    if (
      x >= b.x - b.w / 2 &&
      x <= b.x + b.w / 2 &&
      z >= b.z - b.d / 2 &&
      z <= b.z + b.d / 2
    ) {
      const top = b.y + b.h;
      if (top <= footY + 0.65 && top > highest) {
        highest = top;
      }
    }
  }
  return highest;
}

/** Resolves horizontal cylinder collision against solid map blocks */
export function resolveHorizontalCollision(
  map: MapDef,
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number
): { x: number; z: number } {
  let nx = x;
  let nz = z;

  const limit = map.boundsHalf - radius;
  if (nx > limit) nx = limit;
  if (nx < -limit) nx = -limit;
  if (nz > limit) nz = limit;
  if (nz < -limit) nz = -limit;

  for (let i = 0; i < map.blocks.length; i++) {
    const b = map.blocks[i];
    if (b.kind === 'floor' || b.kind === 'ramp' || b.kind === 'arch') continue;

    const top = b.y + b.h;
    const bottom = b.y;
    // Skip if standing on top of or completely below block
    if (top <= y + 0.55 || bottom >= y + height) continue;

    const minX = b.x - b.w / 2;
    const maxX = b.x + b.w / 2;
    const minZ = b.z - b.d / 2;
    const maxZ = b.z + b.d / 2;

    const closestX = Math.max(minX, Math.min(nx, maxX));
    const closestZ = Math.max(minZ, Math.min(nz, maxZ));
    const dx = nx - closestX;
    const dz = nz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      if (distSq > 0.00001) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        nx += (dx / dist) * push;
        nz += (dz / dist) * push;
      } else {
        // Inside AABB: push along shallowest axis
        const penLeft = Math.abs(nx - minX);
        const penRight = Math.abs(maxX - nx);
        const penFront = Math.abs(nz - minZ);
        const penBack = Math.abs(maxZ - nz);
        const m = Math.min(penLeft, penRight, penFront, penBack);
        if (m === penLeft) nx = minX - radius;
        else if (m === penRight) nx = maxX + radius;
        else if (m === penFront) nz = minZ - radius;
        else nz = maxZ + radius;
      }
    }
  }
  return { x: nx, z: nz };
}

/** Ray-AABB distance test for server/client hitscan & line-of-sight checks */
export function rayIntersectBlock(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  b: AABB
): number | null {
  if (b.kind === 'floor' || b.kind === 'arch') return null;
  const minX = b.x - b.w / 2;
  const maxX = b.x + b.w / 2;
  const minY = b.y;
  const maxY = b.y + b.h;
  const minZ = b.z - b.d / 2;
  const maxZ = b.z + b.d / 2;

  let tmin = -Infinity;
  let tmax = Infinity;

  if (Math.abs(dx) > 1e-6) {
    const tx1 = (minX - ox) / dx;
    const tx2 = (maxX - ox) / dx;
    tmin = Math.max(tmin, Math.min(tx1, tx2));
    tmax = Math.min(tmax, Math.max(tx1, tx2));
  } else if (ox < minX || ox > maxX) return null;

  if (Math.abs(dy) > 1e-6) {
    const ty1 = (minY - oy) / dy;
    const ty2 = (maxY - oy) / dy;
    tmin = Math.max(tmin, Math.min(ty1, ty2));
    tmax = Math.min(tmax, Math.max(ty1, ty2));
  } else if (oy < minY || oy > maxY) return null;

  if (Math.abs(dz) > 1e-6) {
    const tz1 = (minZ - oz) / dz;
    const tz2 = (maxZ - oz) / dz;
    tmin = Math.max(tmin, Math.min(tz1, tz2));
    tmax = Math.min(tmax, Math.max(tz1, tz2));
  } else if (oz < minZ || oz > maxZ) return null;

  if (tmax >= Math.max(0, tmin)) {
    return tmin >= 0 ? tmin : tmax;
  }
  return null;
}

export function lineOfSightDistance(
  map: MapDef,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  maxDist: number
): number {
  let closest = maxDist;
  for (let i = 0; i < map.blocks.length; i++) {
    const b = map.blocks[i];
    if (b.kind === 'ramp') continue;
    const t = rayIntersectBlock(ox, oy, oz, dx, dy, dz, b);
    if (t !== null && t > 0.05 && t < closest) {
      closest = t;
    }
  }
  // Check floor plane y = 0
  if (dy < -1e-5) {
    const tf = -oy / dy;
    if (tf > 0.05 && tf < closest) closest = tf;
  }
  return closest;
}

const STATION_04: MapDef = {
  id: 'station04',
  name: 'Station 04',
  subtitle: 'Orbital Defense Hangar',
  previewImage: '/src/assets/images/chapter_station_1798380112149.jpg',
  boundsHalf: 29,
  theme: {
    skyTop: '#070f1e',
    skyHorizon: '#162c4a',
    skyBottom: '#070b12',
    fogColor: '#122238',
    fogDensity: 0.0085,
    keyColor: '#ffdcb2',
    keyIntensity: 2.3,
    keyDir: { x: 24, y: 38, z: 18 },
    hemiSky: '#7fb3e8',
    hemiGround: '#242c38',
    hemiIntensity: 1.05,
    rimColor: '#56b4ff',
    rimIntensity: 1.1,
    ringColor: '#cfe6ff',
    ringGlow: '#38bdf8',
    primaryColor: '#364150',
    secondaryColor: '#222b36',
    accentColor: '#f59e0b',
    trimColor: '#64748b',
    surfaceStyle: 'station',
    starDensity: 1.0,
    outdoor: false,
  },
  blocks: [
    // Perimeter armored bulkhead walls with low sightlines / pillars
    { id: 'w-n', x: 0, y: 0, z: -29.5, w: 60, h: 11, d: 1.2, kind: 'wall', tint: 'secondary' },
    { id: 'w-s', x: 0, y: 0, z: 29.5, w: 60, h: 11, d: 1.2, kind: 'wall', tint: 'secondary' },
    { id: 'w-e', x: 29.5, y: 0, z: 0, w: 1.2, h: 5.2, d: 60, kind: 'wall', tint: 'secondary' },
    { id: 'w-w', x: -29.5, y: 0, z: 0, w: 1.2, h: 5.2, d: 60, kind: 'wall', tint: 'secondary' },
    // Elevated side catwalks (Lockout / Foundation style)
    { id: 'cat-w', x: -19, y: 0, z: 0, w: 9, h: 3.6, d: 24, kind: 'platform', tint: 'primary' },
    { id: 'cat-e', x: 19, y: 0, z: 0, w: 9, h: 3.6, d: 24, kind: 'platform', tint: 'primary' },
    // Ramps up to catwalks
    { id: 'ramp-wn', x: -19, y: 0, z: -15.5, w: 5.2, h: 3.6, d: 7.4, kind: 'ramp', rampDir: 'pz', tint: 'trim' },
    { id: 'ramp-ws', x: -19, y: 0, z: 15.5, w: 5.2, h: 3.6, d: 7.4, kind: 'ramp', rampDir: 'nz', tint: 'trim' },
    { id: 'ramp-en', x: 19, y: 0, z: -15.5, w: 5.2, h: 3.6, d: 7.4, kind: 'ramp', rampDir: 'pz', tint: 'trim' },
    { id: 'ramp-es', x: 19, y: 0, z: 15.5, w: 5.2, h: 3.6, d: 7.4, kind: 'ramp', rampDir: 'nz', tint: 'trim' },
    // Central Reactor Bridge & Lower Pedestal
    { id: 'mid-deck', x: 0, y: 0, z: 0, w: 10, h: 1.8, d: 10, kind: 'platform', tint: 'trim' },
    { id: 'mid-bridge-w', x: -9.8, y: 3.0, z: 0, w: 9.8, h: 0.65, d: 3.8, kind: 'bridge', tint: 'primary' },
    { id: 'mid-bridge-e', x: 9.8, y: 3.0, z: 0, w: 9.8, h: 0.65, d: 3.8, kind: 'bridge', tint: 'primary' },
    { id: 'mid-top', x: 0, y: 3.0, z: 0, w: 5.2, h: 0.7, d: 5.2, kind: 'bridge', tint: 'accent' },
    // Structural pillars
    { id: 'pil-nw', x: -9.5, y: 0, z: -11, w: 2.2, h: 11, d: 2.2, kind: 'pillar', tint: 'secondary' },
    { id: 'pil-ne', x: 9.5, y: 0, z: -11, w: 2.2, h: 11, d: 2.2, kind: 'pillar', tint: 'secondary' },
    { id: 'pil-sw', x: -9.5, y: 0, z: 11, w: 2.2, h: 11, d: 2.2, kind: 'pillar', tint: 'secondary' },
    { id: 'pil-se', x: 9.5, y: 0, z: 11, w: 2.2, h: 11, d: 2.2, kind: 'pillar', tint: 'secondary' },
    // North & South Command balconies
    { id: 'bal-n', x: 0, y: 0, z: -22, w: 16, h: 2.2, d: 6, kind: 'platform', tint: 'primary' },
    { id: 'bal-s', x: 0, y: 0, z: 22, w: 16, h: 2.2, d: 6, kind: 'platform', tint: 'primary' },
    { id: 'ramp-n', x: 0, y: 0, z: -16.8, w: 6, h: 2.2, d: 4.8, kind: 'ramp', rampDir: 'nz', tint: 'trim' },
    { id: 'ramp-s', x: 0, y: 0, z: 16.8, w: 6, h: 2.2, d: 4.8, kind: 'ramp', rampDir: 'pz', tint: 'trim' },
    // Tactical cover crates
    { id: 'cr-1', x: -5.5, y: 0, z: -5.5, w: 2.2, h: 1.5, d: 1.6, kind: 'crate', tint: 'accent' },
    { id: 'cr-2', x: 5.5, y: 0, z: 5.5, w: 2.2, h: 1.5, d: 1.6, kind: 'crate', tint: 'accent' },
    { id: 'cr-3', x: 5.5, y: 0, z: -5.5, w: 1.6, h: 1.5, d: 2.2, kind: 'crate', tint: 'trim' },
    { id: 'cr-4', x: -5.5, y: 0, z: 5.5, w: 1.6, h: 1.5, d: 2.2, kind: 'crate', tint: 'trim' },
    { id: 'cr-5', x: -19, y: 3.6, z: -5, w: 1.5, h: 1.3, d: 3.4, kind: 'barrier', tint: 'accent' },
    { id: 'cr-6', x: 19, y: 3.6, z: 5, w: 1.5, h: 1.3, d: 3.4, kind: 'barrier', tint: 'accent' },
    // Overhead hangar arches
    { id: 'arch-1', x: 0, y: 10.5, z: -11, w: 60, h: 1.5, d: 2.4, kind: 'arch', tint: 'secondary' },
    { id: 'arch-2', x: 0, y: 10.5, z: 11, w: 60, h: 1.5, d: 2.4, kind: 'arch', tint: 'secondary' },
    { id: 'arch-3', x: 0, y: 10.5, z: 0, w: 60, h: 1.2, d: 1.8, kind: 'arch', tint: 'trim' },
  ],
  jumpPads: [
    { id: 'jp-w', x: -11.5, y: 0, z: 0, radius: 1.8, vx: 0, vy: 14.5, vz: 0 },
    { id: 'jp-e', x: 11.5, y: 0, z: 0, radius: 1.8, vx: 0, vy: 14.5, vz: 0 },
  ],
  spawns: [
    { x: -19, y: 4, z: 0 },
    { x: 19, y: 4, z: 0 },
    { x: 0, y: 2.6, z: -22 },
    { x: 0, y: 2.6, z: 22 },
    { x: -13, y: 0.4, z: -20 },
    { x: 13, y: 0.4, z: 20 },
    { x: 13, y: 0.4, z: -20 },
    { x: -13, y: 0.4, z: 20 },
  ],
  redSpawns: [
    { x: -19, y: 4, z: 0 },
    { x: -13, y: 0.4, z: -18 },
    { x: -13, y: 0.4, z: 18 },
    { x: -6, y: 2.6, z: 22 },
  ],
  blueSpawns: [
    { x: 19, y: 4, z: 0 },
    { x: 13, y: 0.4, z: 18 },
    { x: 13, y: 0.4, z: -18 },
    { x: 6, y: 2.6, z: -22 },
  ],
  hillZone: { x: 0, y: 3.7, z: 0, radius: 4.5 },
  weaponPickups: [
    { id: 'pk-rail-n', weapon: 'rail', x: 0, y: 2.6, z: -22.5, respawnSec: 25 },
    { id: 'pk-sword-mid', weapon: 'sword', x: 0, y: 4.1, z: 0, respawnSec: 28 },
    { id: 'pk-plasma-w', weapon: 'plasma', x: -19, y: 4.0, z: 8, respawnSec: 15 },
    { id: 'pk-plasma-e', weapon: 'plasma', x: 19, y: 4.0, z: -8, respawnSec: 15 },
    { id: 'pk-br-s', weapon: 'br', x: 0, y: 2.6, z: 22.5, respawnSec: 12 },
  ],
};

const MONOLITH: MapDef = {
  id: 'monolith',
  name: 'Monolith',
  subtitle: 'Ancient Ring Courtyard',
  previewImage: '/src/assets/images/chapter_monolith_1798380112743.jpg',
  boundsHalf: 32,
  theme: {
    skyTop: '#2b67a0',
    skyHorizon: '#c5e2f2',
    skyBottom: '#6a8274',
    fogColor: '#b7d4e6',
    fogDensity: 0.0068,
    keyColor: '#fff1d0',
    keyIntensity: 2.7,
    keyDir: { x: 35, y: 48, z: 22 },
    hemiSky: '#a8d5ff',
    hemiGround: '#4a5c44',
    hemiIntensity: 1.2,
    rimColor: '#5eead4',
    rimIntensity: 0.7,
    ringColor: '#f8fafc',
    ringGlow: '#38bdf8',
    primaryColor: '#c2b9a5',
    secondaryColor: '#6f7882',
    accentColor: '#06b6d4',
    trimColor: '#4e5d66',
    surfaceStyle: 'monolith',
    starDensity: 0.15,
    outdoor: true,
  },
  blocks: [
    // Natural perimeter stone parapets (low so mountains & ring dominate skyline)
    { id: 'par-n', x: 0, y: 0, z: -32.2, w: 66, h: 1.8, d: 1.6, kind: 'barrier', tint: 'secondary' },
    { id: 'par-s', x: 0, y: 0, z: 32.2, w: 66, h: 1.8, d: 1.6, kind: 'barrier', tint: 'secondary' },
    { id: 'par-e', x: 32.2, y: 0, z: 0, w: 1.6, h: 1.8, d: 66, kind: 'barrier', tint: 'secondary' },
    { id: 'par-w', x: -32.2, y: 0, z: 0, w: 1.6, h: 1.8, d: 66, kind: 'barrier', tint: 'secondary' },
    // Central Sanctum Dais
    { id: 'dais-base', x: 0, y: 0, z: 0, w: 14, h: 1.4, d: 14, kind: 'platform', tint: 'primary' },
    { id: 'dais-ramp-n', x: 0, y: 0, z: -9.5, w: 5.5, h: 1.4, d: 5, kind: 'ramp', rampDir: 'pz', tint: 'trim' },
    { id: 'dais-ramp-s', x: 0, y: 0, z: 9.5, w: 5.5, h: 1.4, d: 5, kind: 'ramp', rampDir: 'nz', tint: 'trim' },
    { id: 'dais-ramp-w', x: -9.5, y: 0, z: 0, w: 5, h: 1.4, d: 5.5, kind: 'ramp', rampDir: 'px', tint: 'trim' },
    { id: 'dais-ramp-e', x: 9.5, y: 0, z: 0, w: 5, h: 1.4, d: 5.5, kind: 'ramp', rampDir: 'nx', tint: 'trim' },
    // Four Towering Forerunner Obelisk Pillars
    { id: 'ob-1', x: -12, y: 0, z: -12, w: 3.4, h: 18, d: 3.4, kind: 'pillar', tint: 'secondary' },
    { id: 'ob-2', x: 12, y: 0, z: -12, w: 3.4, h: 18, d: 3.4, kind: 'pillar', tint: 'secondary' },
    { id: 'ob-3', x: -12, y: 0, z: 12, w: 3.4, h: 18, d: 3.4, kind: 'pillar', tint: 'secondary' },
    { id: 'ob-4', x: 12, y: 0, z: 12, w: 3.4, h: 18, d: 3.4, kind: 'pillar', tint: 'secondary' },
    // Sniper Tower (North-West) & Mirror Bastion (South-East)
    { id: 'tw-nw', x: -22, y: 0, z: -22, w: 10, h: 4.8, d: 10, kind: 'platform', tint: 'secondary' },
    { id: 'tw-nw-r', x: -14, y: 0, z: -22, w: 6.5, h: 4.8, d: 4.2, kind: 'ramp', rampDir: 'nx', tint: 'trim' },
    { id: 'tw-se', x: 22, y: 0, z: 22, w: 10, h: 4.8, d: 10, kind: 'platform', tint: 'secondary' },
    { id: 'tw-se-r', x: 14, y: 0, z: 22, w: 6.5, h: 4.8, d: 4.2, kind: 'ramp', rampDir: 'px', tint: 'trim' },
    // Side Aqueduct Galleries
    { id: 'aq-ne', x: 22, y: 0, z: -18, w: 9, h: 2.8, d: 14, kind: 'platform', tint: 'primary' },
    { id: 'aq-sw', x: -22, y: 0, z: 18, w: 9, h: 2.8, d: 14, kind: 'platform', tint: 'primary' },
    { id: 'aq-ne-r', x: 22, y: 0, z: -8, w: 4.6, h: 2.8, d: 6.4, kind: 'ramp', rampDir: 'nz', tint: 'trim' },
    { id: 'aq-sw-r', x: -22, y: 0, z: 8, w: 4.6, h: 2.8, d: 6.4, kind: 'ramp', rampDir: 'pz', tint: 'trim' },
    // Ancient stone cover monoliths
    { id: 'cov-1', x: 0, y: 1.4, z: -4.2, w: 3.6, h: 1.6, d: 1.0, kind: 'barrier', tint: 'accent' },
    { id: 'cov-2', x: 0, y: 1.4, z: 4.2, w: 3.6, h: 1.6, d: 1.0, kind: 'barrier', tint: 'accent' },
    { id: 'cov-3', x: -20, y: 0, z: 0, w: 2.4, h: 2.4, d: 5.2, kind: 'crate', tint: 'primary' },
    { id: 'cov-4', x: 20, y: 0, z: 0, w: 2.4, h: 2.4, d: 5.2, kind: 'crate', tint: 'primary' },
    { id: 'cov-5', x: 0, y: 0, z: -22, w: 6.0, h: 1.8, d: 2.0, kind: 'crate', tint: 'primary' },
    { id: 'cov-6', x: 0, y: 0, z: 22, w: 6.0, h: 1.8, d: 2.0, kind: 'crate', tint: 'primary' },
    // Outer ruins lintels
    { id: 'ar-n', x: 0, y: 17.5, z: -12, w: 27.4, h: 1.4, d: 2.8, kind: 'arch', tint: 'secondary' },
    { id: 'ar-s', x: 0, y: 17.5, z: 12, w: 27.4, h: 1.4, d: 2.8, kind: 'arch', tint: 'secondary' },
  ],
  jumpPads: [
    { id: 'jp-nw', x: -22, y: 0, z: -12, radius: 1.9, vx: 0, vy: 15.8, vz: -3.2 },
    { id: 'jp-se', x: 22, y: 0, z: 12, radius: 1.9, vx: 0, vy: 15.8, vz: 3.2 },
  ],
  spawns: [
    { x: -22, y: 5.2, z: -22 },
    { x: 22, y: 5.2, z: 22 },
    { x: 22, y: 3.2, z: -18 },
    { x: -22, y: 3.2, z: 18 },
    { x: 0, y: 0.4, z: -26 },
    { x: 0, y: 0.4, z: 26 },
    { x: -26, y: 0.4, z: 0 },
    { x: 26, y: 0.4, z: 0 },
  ],
  redSpawns: [
    { x: -22, y: 5.2, z: -22 },
    { x: -22, y: 3.2, z: 18 },
    { x: -26, y: 0.4, z: 0 },
    { x: -6, y: 0.4, z: -26 },
  ],
  blueSpawns: [
    { x: 22, y: 5.2, z: 22 },
    { x: 22, y: 3.2, z: -18 },
    { x: 26, y: 0.4, z: 0 },
    { x: 6, y: 0.4, z: 26 },
  ],
  hillZone: { x: 0, y: 1.4, z: 0, radius: 5.5 },
  weaponPickups: [
    { id: 'm-rail-nw', weapon: 'rail', x: -22, y: 5.2, z: -22, respawnSec: 25 },
    { id: 'm-rail-se', weapon: 'rail', x: 22, y: 5.2, z: 22, respawnSec: 25 },
    { id: 'm-sword', weapon: 'sword', x: 0, y: 1.8, z: 0, respawnSec: 28 },
    { id: 'm-plasma-ne', weapon: 'plasma', x: 22, y: 3.2, z: -18, respawnSec: 15 },
    { id: 'm-plasma-sw', weapon: 'plasma', x: -22, y: 3.2, z: 18, respawnSec: 15 },
  ],
};

const CITADEL: MapDef = {
  id: 'citadel',
  name: 'Citadel Spire',
  subtitle: 'Twilight Plasma Sanctum',
  previewImage: '/src/assets/images/chapter_citadel_1798380112809.jpg',
  boundsHalf: 30,
  theme: {
    skyTop: '#16112a',
    skyHorizon: '#4c3863',
    skyBottom: '#141024',
    fogColor: '#362749',
    fogDensity: 0.009,
    keyColor: '#ffd4a3',
    keyIntensity: 2.35,
    keyDir: { x: -25, y: 40, z: 24 },
    hemiSky: '#a78bfa',
    hemiGround: '#1e1b2e',
    hemiIntensity: 1.0,
    rimColor: '#fbbf24',
    rimIntensity: 1.15,
    ringColor: '#f5d0fe',
    ringGlow: '#f59e0b',
    primaryColor: '#2c273b',
    secondaryColor: '#1a1626',
    accentColor: '#f59e0b',
    trimColor: '#6d5e8c',
    surfaceStyle: 'citadel',
    starDensity: 0.85,
    outdoor: true,
  },
  blocks: [
    // Obsidian balustrade rim
    { id: 'cp-n', x: 0, y: 0, z: -30.2, w: 62, h: 2.1, d: 1.4, kind: 'barrier', tint: 'secondary' },
    { id: 'cp-s', x: 0, y: 0, z: 30.2, w: 62, h: 2.1, d: 1.4, kind: 'barrier', tint: 'secondary' },
    { id: 'cp-e', x: 30.2, y: 0, z: 0, w: 1.4, h: 2.1, d: 62, kind: 'barrier', tint: 'secondary' },
    { id: 'cp-w', x: -30.2, y: 0, z: 0, w: 1.4, h: 2.1, d: 62, kind: 'barrier', tint: 'secondary' },
    // Grand Central Altar Bridge
    { id: 'altar', x: 0, y: 0, z: 0, w: 11, h: 2.6, d: 11, kind: 'platform', tint: 'primary' },
    { id: 'br-n', x: 0, y: 2.0, z: -13.5, w: 5.8, h: 0.6, d: 16, kind: 'bridge', tint: 'trim' },
    { id: 'br-s', x: 0, y: 2.0, z: 13.5, w: 5.8, h: 0.6, d: 16, kind: 'bridge', tint: 'trim' },
    { id: 'cit-plat-n', x: 0, y: 0, z: -24, w: 18, h: 2.6, d: 9, kind: 'platform', tint: 'secondary' },
    { id: 'cit-plat-s', x: 0, y: 0, z: 24, w: 18, h: 2.6, d: 9, kind: 'platform', tint: 'secondary' },
    // Diagonal side ramps up to central altar
    { id: 'cr-w', x: -9.5, y: 0, z: 0, w: 8, h: 2.6, d: 5, kind: 'ramp', rampDir: 'px', tint: 'accent' },
    { id: 'cr-e', x: 9.5, y: 0, z: 0, w: 8, h: 2.6, d: 5, kind: 'ramp', rampDir: 'nx', tint: 'accent' },
    // Twin Sanctum Pylons
    { id: 'pyl-1', x: -16, y: 0, z: -14, w: 3.2, h: 16, d: 3.2, kind: 'pillar', tint: 'secondary' },
    { id: 'pyl-2', x: 16, y: 0, z: -14, w: 3.2, h: 16, d: 3.2, kind: 'pillar', tint: 'secondary' },
    { id: 'pyl-3', x: -16, y: 0, z: 14, w: 3.2, h: 16, d: 3.2, kind: 'pillar', tint: 'secondary' },
    { id: 'pyl-4', x: 16, y: 0, z: 14, w: 3.2, h: 16, d: 3.2, kind: 'pillar', tint: 'secondary' },
    // Upper floating wing platforms
    { id: 'wing-w', x: -20, y: 0, z: 0, w: 7, h: 3.8, d: 12, kind: 'platform', tint: 'primary' },
    { id: 'wing-e', x: 20, y: 0, z: 0, w: 7, h: 3.8, d: 12, kind: 'platform', tint: 'primary' },
    { id: 'wing-wn-r', x: -20, y: 0, z: -9.5, w: 4.5, h: 3.8, d: 7, kind: 'ramp', rampDir: 'pz', tint: 'trim' },
    { id: 'wing-es-r', x: 20, y: 0, z: 9.5, w: 4.5, h: 3.8, d: 7, kind: 'ramp', rampDir: 'nz', tint: 'trim' },
    // Cover chevrons
    { id: 'cc-1', x: -10, y: 0, z: -8, w: 2.8, h: 1.7, d: 1.6, kind: 'crate', tint: 'trim' },
    { id: 'cc-2', x: 10, y: 0, z: 8, w: 2.8, h: 1.7, d: 1.6, kind: 'crate', tint: 'trim' },
    { id: 'cc-3', x: 10, y: 0, z: -8, w: 2.8, h: 1.7, d: 1.6, kind: 'crate', tint: 'trim' },
    { id: 'cc-4', x: -10, y: 0, z: 8, w: 2.8, h: 1.7, d: 1.6, kind: 'crate', tint: 'trim' },
    // Sanctum ceiling arch
    { id: 'ca-1', x: 0, y: 15.5, z: -14, w: 35, h: 1.6, d: 2.6, kind: 'arch', tint: 'secondary' },
    { id: 'ca-2', x: 0, y: 15.5, z: 14, w: 35, h: 1.6, d: 2.6, kind: 'arch', tint: 'secondary' },
  ],
  jumpPads: [
    { id: 'cjp-w', x: -20, y: 0, z: 11, radius: 1.9, vx: 0, vy: 15.5, vz: -2 },
    { id: 'cjp-e', x: 20, y: 0, z: -11, radius: 1.9, vx: 0, vy: 15.5, vz: 2 },
  ],
  spawns: [
    { x: 0, y: 3.1, z: -24 },
    { x: 0, y: 3.1, z: 24 },
    { x: -20, y: 4.2, z: 0 },
    { x: 20, y: 4.2, z: 0 },
    { x: -18, y: 0.4, z: -22 },
    { x: 18, y: 0.4, z: 22 },
    { x: 18, y: 0.4, z: -22 },
    { x: -18, y: 0.4, z: 22 },
  ],
  redSpawns: [
    { x: 0, y: 3.1, z: -24 },
    { x: -18, y: 0.4, z: -22 },
    { x: 18, y: 0.4, z: -22 },
    { x: -20, y: 4.2, z: -2 },
  ],
  blueSpawns: [
    { x: 0, y: 3.1, z: 24 },
    { x: 18, y: 0.4, z: 22 },
    { x: -18, y: 0.4, z: 22 },
    { x: 20, y: 4.2, z: 2 },
  ],
  hillZone: { x: 0, y: 2.6, z: 0, radius: 5.0 },
  weaponPickups: [
    { id: 'c-sword', weapon: 'sword', x: 0, y: 3.0, z: 0, respawnSec: 25 },
    { id: 'c-rail-w', weapon: 'rail', x: -20, y: 4.2, z: 0, respawnSec: 24 },
    { id: 'c-rail-e', weapon: 'rail', x: 20, y: 4.2, z: 0, respawnSec: 24 },
    { id: 'c-plasma-n', weapon: 'plasma', x: 0, y: 3.0, z: -24, respawnSec: 14 },
    { id: 'c-plasma-s', weapon: 'plasma', x: 0, y: 3.0, z: 24, respawnSec: 14 },
  ],
};

export const MAPS: Record<MapId, MapDef> = {
  station04: STATION_04,
  monolith: MONOLITH,
  citadel: CITADEL,
};

export const MAP_LIST: MapDef[] = [STATION_04, MONOLITH, CITADEL];
