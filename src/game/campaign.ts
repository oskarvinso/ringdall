import type { CampaignRecord, Difficulty, MapId, Vec3 } from '../../shared/types';

export type EnemyArchetype = 'skirmisher' | 'vanguard' | 'commander' | 'sentinel' | 'warden';

export interface CampaignWaveDef {
  commsSpeaker: string;
  commsLine: string;
  spawns: Array<{ type: EnemyArchetype; pos: Vec3 }>;
}

export interface CampaignChapterDef {
  id: number;
  numeral: string;
  title: string;
  location: string;
  mapId: MapId;
  image: string;
  summary: string;
  objectiveLabel: string;
  beacons: Vec3[];
  waves: CampaignWaveDef[];
}

export const DIFFICULTY_SCALING: Record<
  Difficulty,
  { label: string; enemyHp: number; enemyDmg: number; fireRate: number; scoreMult: number }
> = {
  normal: { label: 'Normal', enemyHp: 1.0, enemyDmg: 0.72, fireRate: 0.85, scoreMult: 1.0 },
  heroic: { label: 'Heroic', enemyHp: 1.32, enemyDmg: 1.05, fireRate: 1.1, scoreMult: 1.5 },
  legendary: { label: 'Legendary', enemyHp: 1.65, enemyDmg: 1.4, fireRate: 1.35, scoreMult: 2.2 },
};

export const CAMPAIGN_CHAPTERS: CampaignChapterDef[] = [
  {
    id: 1,
    numeral: 'Chapter 1',
    title: 'Orbital Breach',
    location: 'Station 04 · Hangar Deck',
    mapId: 'station04',
    image: '/src/assets/images/chapter_station_1798380112149.jpg',
    summary:
      'Hostile boarding pods have ruptured the outer bulkhead of Station 04. Clear the deck, destroy both plasma relays, and repel the strike commander.',
    objectiveLabel: 'Destroy plasma relays & clear hostiles',
    beacons: [
      { x: -19, y: 3.6, z: 0 },
      { x: 19, y: 3.6, z: 0 },
    ],
    waves: [
      {
        commsSpeaker: 'Fleet Control',
        commsLine: 'Hull integrity breached on Hangar Four. Skirmishers are moving across the lower catwalks.',
        spawns: [
          { type: 'skirmisher', pos: { x: -11, y: 0.1, z: -12 } },
          { type: 'skirmisher', pos: { x: 11, y: 0.1, z: -12 } },
          { type: 'skirmisher', pos: { x: 0, y: 2.3, z: -22 } },
          { type: 'vanguard', pos: { x: -19, y: 3.7, z: -6 } },
        ],
      },
      {
        commsSpeaker: 'AI Relay',
        commsLine: 'Second wave inbound with Vanguard marksmen. Watch your shields and use the upper ramps.',
        spawns: [
          { type: 'vanguard', pos: { x: 19, y: 3.7, z: 6 } },
          { type: 'skirmisher', pos: { x: -8, y: 0.1, z: -18 } },
          { type: 'skirmisher', pos: { x: 8, y: 0.1, z: -18 } },
          { type: 'sentinel', pos: { x: 0, y: 5.5, z: -8 } },
          { type: 'commander', pos: { x: 0, y: 2.3, z: -22 } },
        ],
      },
      {
        commsSpeaker: 'Fleet Control',
        commsLine: 'Final boarding commander on the central bridge. Finish the sweep to secure the station.',
        spawns: [
          { type: 'commander', pos: { x: 0, y: 3.8, z: 0 } },
          { type: 'vanguard', pos: { x: -19, y: 3.7, z: 4 } },
          { type: 'vanguard', pos: { x: 19, y: 3.7, z: -4 } },
          { type: 'sentinel', pos: { x: -8, y: 5.8, z: -6 } },
          { type: 'sentinel', pos: { x: 8, y: 5.8, z: 6 } },
        ],
      },
    ],
  },
  {
    id: 2,
    numeral: 'Chapter 2',
    title: 'Shattered Monolith',
    location: 'Ring Sector 09 · Aqueduct Ruins',
    mapId: 'monolith',
    image: '/src/assets/images/chapter_monolith_1798380112743.jpg',
    summary:
      'Descending onto the sunlit surface of the ring, ancient stone courtyards conceal three harmonic beacons feeding an enemy blockade.',
    objectiveLabel: 'Shatter the 3 harmonic beacons',
    beacons: [
      { x: 0, y: 1.4, z: 0 },
      { x: -22, y: 4.8, z: -22 },
      { x: 22, y: 4.8, z: 22 },
    ],
    waves: [
      {
        commsSpeaker: 'Recon Lead',
        commsLine: 'Visual on the monolith ring above. Three energy beacons are shielding their drop corridor.',
        spawns: [
          { type: 'skirmisher', pos: { x: 0, y: 1.5, z: -2 } },
          { type: 'skirmisher', pos: { x: -9, y: 0.1, z: -9 } },
          { type: 'vanguard', pos: { x: 22, y: 2.9, z: -18 } },
          { type: 'sentinel', pos: { x: 0, y: 6.2, z: 0 } },
        ],
      },
      {
        commsSpeaker: 'AI Relay',
        commsLine: 'Automated sentinels have awakened across the aqueduct. Commanders are flanking from the towers.',
        spawns: [
          { type: 'commander', pos: { x: -22, y: 4.9, z: -22 } },
          { type: 'commander', pos: { x: 22, y: 4.9, z: 22 } },
          { type: 'sentinel', pos: { x: -12, y: 6.0, z: 12 } },
          { type: 'sentinel', pos: { x: 12, y: 6.0, z: -12 } },
          { type: 'skirmisher', pos: { x: 0, y: 0.1, z: -24 } },
        ],
      },
      {
        commsSpeaker: 'Recon Lead',
        commsLine: 'Their heavy guard is collapsing on the dais. Break the last beacons and take the courtyard.',
        spawns: [
          { type: 'commander', pos: { x: 0, y: 1.5, z: 0 } },
          { type: 'vanguard', pos: { x: -22, y: 2.9, z: 18 } },
          { type: 'vanguard', pos: { x: 22, y: 2.9, z: -18 } },
          { type: 'commander', pos: { x: 16, y: 0.1, z: -16 } },
          { type: 'sentinel', pos: { x: 0, y: 6.6, z: -12 } },
        ],
      },
    ],
  },
  {
    id: 3,
    numeral: 'Chapter 3',
    title: 'The Citadel Spire',
    location: 'Sanctum Bridge · High Vault',
    mapId: 'citadel',
    image: '/src/assets/images/chapter_citadel_1798380112809.jpg',
    summary:
      'High above the storm cloud deck, the obsidian spire houses the Covenant Warden. Sever the conduit pylons and bring down the Sanctum guardian.',
    objectiveLabel: 'Neutralize conduits & defeat the Warden',
    beacons: [
      { x: -20, y: 3.8, z: 0 },
      { x: 20, y: 3.8, z: 0 },
    ],
    waves: [
      {
        commsSpeaker: 'Fleet Control',
        commsLine: 'You are on the Citadel bridge. The Sanctum Warden is anchored behind dual conduit pylons.',
        spawns: [
          { type: 'vanguard', pos: { x: -16, y: 0.1, z: -18 } },
          { type: 'vanguard', pos: { x: 16, y: 0.1, z: -18 } },
          { type: 'commander', pos: { x: 0, y: 2.7, z: -24 } },
          { type: 'sentinel', pos: { x: 0, y: 6.5, z: -10 } },
        ],
      },
      {
        commsSpeaker: 'AI Relay',
        commsLine: 'Energy spike detected across the altar. Elite honor guards arriving from both wings.',
        spawns: [
          { type: 'commander', pos: { x: -20, y: 3.9, z: 0 } },
          { type: 'commander', pos: { x: 20, y: 3.9, z: 0 } },
          { type: 'skirmisher', pos: { x: -8, y: 0.1, z: -14 } },
          { type: 'skirmisher', pos: { x: 8, y: 0.1, z: -14 } },
          { type: 'sentinel', pos: { x: -12, y: 6.2, z: 10 } },
          { type: 'sentinel', pos: { x: 12, y: 6.2, z: 10 } },
        ],
      },
      {
        commsSpeaker: 'Fleet Control',
        commsLine: 'The Warden has descended onto the Sanctum altar. Aim for the crown and hold your ground.',
        spawns: [
          { type: 'warden', pos: { x: 0, y: 2.7, z: 0 } },
          { type: 'commander', pos: { x: 0, y: 2.7, z: -24 } },
          { type: 'sentinel', pos: { x: -10, y: 6.2, z: -4 } },
          { type: 'sentinel', pos: { x: 10, y: 6.2, z: -4 } },
        ],
      },
    ],
  },
];

const RECORDS_KEY = 'ringfall_campaign_records_v1';

export function loadCampaignRecords(): Record<number, CampaignRecord> {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<number, CampaignRecord>;
  } catch {
    return {};
  }
}

export function saveCampaignRecord(
  chapterId: number,
  timeSec: number,
  score: number,
  difficulty: Difficulty
): Record<number, CampaignRecord> {
  const records = loadCampaignRecords();
  const prev = records[chapterId];
  const rank: Record<Difficulty, number> = { normal: 1, heroic: 2, legendary: 3 };
  records[chapterId] = {
    completed: true,
    bestTimeSec: prev?.bestTimeSec ? Math.min(prev.bestTimeSec, timeSec) : timeSec,
    bestScore: Math.max(prev?.bestScore ?? 0, score),
    bestDifficulty:
      !prev?.bestDifficulty || rank[difficulty] > rank[prev.bestDifficulty]
        ? difficulty
        : prev.bestDifficulty,
  };
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage issues
  }
  return records;
}
