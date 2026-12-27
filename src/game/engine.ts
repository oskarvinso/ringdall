import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MAPS, getSurfaceHeightAt, resolveHorizontalCollision, lineOfSightDistance } from '../../shared/maps';
import { WEAPONS } from '../../shared/weapons';
import type {
  AABB,
  CampaignHudInfo,
  ClientWsMessage,
  Difficulty,
  GamepadSettings,
  HudSnapshot,
  KillFeedItem,
  MapDef,
  MapId,
  PlayMode,
  PlayerHudState,
  RadarBlip,
  RoomSnapshot,
  ServerWsMessage,
  WeaponId,
} from '../../shared/types';
import { CAMPAIGN_CHAPTERS, DIFFICULTY_SCALING, saveCampaignRecord, type EnemyArchetype } from './campaign';
import { buildMapTextures, type SurfaceTextureSet } from './textures';
import {
  buildBeaconModel,
  buildEnemyModel,
  buildJumpPadModel,
  buildSpartanModel,
  buildViewmodel,
  type CharacterModelRefs,
} from './models';
import { GamepadManager } from './gamepad';
import { audioEngine } from './audio';

const EYE_HEIGHT = 1.68;
const CROUCH_HEIGHT = 1.15;
const PLAYER_RADIUS = 0.56;
const GRAVITY = 21.5;
const JUMP_VEL = 9.4; // Classic Halo floaty arc
const MOVE_SPEED = 9.2;
const CROUCH_SPEED = 4.9;
const MAX_SHIELD = 100;
const MAX_HEALTH = 70;
const SHIELD_DELAY = 3.8;
const SHIELD_RATE = 44;

const _tmpVec = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpRight = new THREE.Vector3();
const _tmpUp = new THREE.Vector3(0, 1, 0);
const _lookTarget = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface LocalPlayerState {
  index: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  crouching: boolean;
  shield: number;
  health: number;
  alive: boolean;
  respawnTimer: number;
  lastDamagedAt: number;
  lowBeepAt: number;
  shieldWasFull: boolean;
  primaryWeapon: WeaponId;
  secondaryWeapon: WeaponId;
  activeSlot: 0 | 1;
  mag: Record<WeaponId, number>;
  reserve: Record<WeaponId, number>;
  heat: number;
  overheated: boolean;
  reloadTimer: number;
  fireCooldown: number;
  burstLeft: number;
  burstTimer: number;
  meleeCooldown: number;
  grenades: number;
  grenadeCooldown: number;
  zoomLevel: number;
  spreadBloom: number;
  bobTime: number;
  recoilKick: number;
  hitmarker: 'none' | 'normal' | 'headshot' | 'kill';
  hitmarkerSeq: number;
  hitmarkerTimer: number;
  aimAssistLocked: boolean;
  damageDirRad: number | null;
  damageFlashSeq: number;
  medal: string | null;
  medalSeq: number;
  medalTimer: number;
  recentKills: number[];
  kills: number;
  deaths: number;
  score: number;
  interactPrompt: string | null;
  usingController: boolean;
  controllerLabel: string;
  camera: THREE.PerspectiveCamera;
  vmContainer: THREE.Group;
  vmModels: Record<WeaponId, THREE.Group>;
  thirdPerson: CharacterModelRefs | null;
  muzzleFlash: THREE.PointLight;
  prevZoomKey: boolean;
}

interface AiEnemy {
  id: string;
  type: EnemyArchetype;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  lastDamagedAt: number;
  fireTimer: number;
  strafeDir: number;
  strafeTimer: number;
  baseY: number;
  refs: CharacterModelRefs;
  alive: boolean;
}

interface CampaignBeacon {
  id: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  group: THREE.Group;
}

interface TracerFX {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface ActiveGrenade {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  timer: number;
  ownerIndex: number;
  mesh: THREE.Mesh;
}

interface PickupVisual {
  id: string;
  weapon: WeaponId;
  x: number;
  y: number;
  z: number;
  available: boolean;
  respawnTimer: number;
  respawnSec: number;
  group: THREE.Group;
}

interface ExplosionFX {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface RemoteVisual {
  id: string;
  refs: CharacterModelRefs;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  curX: number;
  curY: number;
  curZ: number;
  curYaw: number;
  team: string;
  color: string;
  damagedAt: number;
  alive: boolean;
}

export interface EngineLaunchConfig {
  playMode: PlayMode;
  mapId: MapId;
  chapterId?: number;
  difficulty?: Difficulty;
  mpLocalPlayerId?: string | null;
  mpInitialSnapshot?: RoomSnapshot | null;
  sendWs?: (msg: ClientWsMessage) => void;
  onHudUpdate: (snap: HudSnapshot) => void;
  onCampaignFinish?: (chapterId: number, victory: boolean, timeSec: number, score: number) => void;
  getGamepadSettings: () => GamepadSettings;
}

export class GameEngine {
  private container: HTMLElement;
  private cfg: EngineLaunchConfig;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private map: MapDef;
  private textures: SurfaceTextureSet;
  private isSoftwareGl: boolean;
  private gamepadMgr = new GamepadManager();

  private players: LocalPlayerState[] = [];
  private enemies: AiEnemy[] = [];
  private beacons: CampaignBeacon[] = [];
  private pickups: PickupVisual[] = [];
  private tracers: TracerFX[] = [];
  private grenades: ActiveGrenade[] = [];
  private explosions: ExplosionFX[] = [];
  private remoteVisuals = new Map<string, RemoteVisual>();
  private jumpPadMeshes: THREE.Group[] = [];
  private hillRingMesh: THREE.Mesh | null = null;
  private pmremEnvTex: THREE.Texture | null = null;

  private keys = new Set<string>();
  private mouseDown = false;
  private pointerLocked = false;
  private paused = false;
  private disposed = false;
  private frameId = 0;
  private lastTime = 0;
  private hudTimer = 0;
  private wsStateTimer = 0;
  private animTime = 0;

  // Campaign runtime
  private chapterId = 1;
  private difficulty: Difficulty = 'normal';
  private waveIndex = 0;
  private waveTransitionTimer = 0;
  private campaignElapsed = 0;
  private campaignCompleted = false;
  private campaignFailed = false;
  private commsLine: string | null = null;
  private commsSpeaker: string | null = null;
  private commsTimer = 0;

  // Multiplayer runtime
  private mpSnapshot: RoomSnapshot | null = null;
  private mpConnected = true;

  // Splitscreen runtime
  private splitKills = [0, 0];
  private splitWinner: string | null = null;
  private splitKillFeed: KillFeedItem[] = [];

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundPointerLockChange: () => void;
  private boundResize: () => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundContextLost: (e: Event) => void;

  constructor(container: HTMLElement, cfg: EngineLaunchConfig) {
    this.container = container;
    this.cfg = cfg;
    this.map = MAPS[cfg.mapId];
    this.difficulty = cfg.difficulty ?? 'normal';
    this.chapterId = cfg.chapterId ?? 1;
    this.mpSnapshot = cfg.mpInitialSnapshot ?? null;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Studio PBR reflections via RoomEnvironment on all devices
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnvTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.pmremEnvTex;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = buildMapTextures(this.map.theme, maxAniso);
    this.scene.background = this.textures.skyMap;
    this.scene.fog = new THREE.FogExp2(this.map.theme.fogColor, this.map.theme.fogDensity);

    this.buildLighting();
    this.buildArena();
    this.initPlayers();

    if (cfg.playMode === 'history') {
      this.initCampaignChapter();
    }
    if (cfg.playMode === 'multiplayer' && this.mpSnapshot) {
      this.applyRoomSnapshot(this.mpSnapshot);
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.players[0].camera);
    }

    // Input listeners
    this.boundKeyDown = this.onKeyDown.bind(this);
    this.boundKeyUp = this.onKeyUp.bind(this);
    this.boundMouseMove = this.onMouseMove.bind(this);
    this.boundMouseDown = this.onMouseDown.bind(this);
    this.boundMouseUp = this.onMouseUp.bind(this);
    this.boundWheel = this.onWheel.bind(this);
    this.boundPointerLockChange = this.onPointerLockChange.bind(this);
    this.boundResize = this.onResize.bind(this);
    this.boundContextMenu = (e) => e.preventDefault();
    this.boundContextLost = (e) => e.preventDefault();

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('mousemove', this.boundMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('wheel', this.boundWheel, { passive: true });
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);
    window.addEventListener('resize', this.boundResize);
    this.renderer.domElement.addEventListener('contextmenu', this.boundContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);

    this.lastTime = performance.now();
    this.tick();
  }

  private buildLighting(): void {
    const t = this.map.theme;
    const hemi = new THREE.HemisphereLight(t.hemiSky, t.hemiGround, t.hemiIntensity);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(t.keyColor, t.keyIntensity);
    key.position.set(t.keyDir.x, t.keyDir.y, t.keyDir.z);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.width = 2048;
      key.shadow.mapSize.height = 2048;
      const d = 38;
      key.shadow.camera.left = -d;
      key.shadow.camera.right = d;
      key.shadow.camera.top = d;
      key.shadow.camera.bottom = -d;
      key.shadow.camera.near = 2;
      key.shadow.camera.far = 110;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.03;
    }
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(t.rimColor, t.rimIntensity);
    rim.position.set(-t.keyDir.x * 0.8, t.keyDir.y * 0.65, -t.keyDir.z * 0.9);
    this.scene.add(rim);
  }

  private buildRampGeometry(b: AABB): THREE.BufferGeometry {
    const hw = b.w / 2;
    const hd = b.d / 2;
    const h = b.h;
    // Build a wedge prism with top face ascending along rampDir
    let yNW = 0, yNE = 0, ySW = 0, ySE = 0;
    if (b.rampDir === 'px') { yNE = h; ySE = h; }
    else if (b.rampDir === 'nx') { yNW = h; ySW = h; }
    else if (b.rampDir === 'pz') { ySW = h; ySE = h; }
    else { yNW = h; yNE = h; }

    const vertices = new Float32Array([
      // Top slope (2 tris)
      -hw, yNW, -hd,  -hw, ySW, hd,   hw, ySE, hd,
      -hw, yNW, -hd,   hw, ySE, hd,   hw, yNE, -hd,
      // Bottom
      -hw, 0, -hd,     hw, 0, hd,    -hw, 0, hd,
      -hw, 0, -hd,     hw, 0, -hd,    hw, 0, hd,
      // North (-z)
      -hw, 0, -hd,    -hw, yNW, -hd,  hw, yNE, -hd,
      -hw, 0, -hd,     hw, yNE, -hd,  hw, 0, -hd,
      // South (+z)
      -hw, 0, hd,      hw, ySE, hd,  -hw, ySW, hd,
      -hw, 0, hd,      hw, 0, hd,     hw, ySE, hd,
      // West (-x)
      -hw, 0, -hd,    -hw, 0, hd,    -hw, ySW, hd,
      -hw, 0, -hd,    -hw, ySW, hd,  -hw, yNW, -hd,
      // East (+x)
      hw, 0, -hd,      hw, yNE, -hd,  hw, ySE, hd,
      hw, 0, -hd,      hw, ySE, hd,   hw, 0, hd,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geo.computeVertexNormals();
    return geo;
  }

  private buildArena(): void {
    const t = this.map.theme;
    const floorSize = this.map.boundsHalf * 2 + 2;
    const floorGeo = new THREE.PlaneGeometry(floorSize, floorSize);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.textures.floorMap,
      bumpMap: this.textures.bumpMap,
      bumpScale: 0.04,
      roughness: t.surfaceStyle === 'monolith' ? 0.82 : 0.48,
      metalness: t.surfaceStyle === 'station' ? 0.55 : t.surfaceStyle === 'citadel' ? 0.42 : 0.12,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Outer distant terrain skirt for outdoor maps (no void edge!)
    if (t.outdoor) {
      const skirtGeo = new THREE.RingGeometry(this.map.boundsHalf + 1, 220, 48);
      const skirtMat = new THREE.MeshStandardMaterial({
        color: t.surfaceStyle === 'monolith' ? 0x3b5240 : 0x191326,
        roughness: 0.94,
        metalness: 0.05,
      });
      const skirt = new THREE.Mesh(skirtGeo, skirtMat);
      skirt.rotation.x = -Math.PI / 2;
      skirt.position.y = -2.2;
      this.scene.add(skirt);

      // Instanced distant mountain peaks / crystal spires
      const peakCount = 26;
      const peakGeo = new THREE.ConeGeometry(16, 46, 5);
      const peakMat = new THREE.MeshStandardMaterial({
        color: t.surfaceStyle === 'monolith' ? 0x5c6e73 : 0x241c38,
        roughness: 0.9,
        metalness: 0.15,
      });
      const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < peakCount; i++) {
        const ang = (i / peakCount) * Math.PI * 2;
        const dist = 76 + (i % 4) * 18;
        dummy.position.set(Math.cos(ang) * dist, 10 + (i % 3) * 6, Math.sin(ang) * dist);
        dummy.scale.set(0.8 + (i % 5) * 0.25, 0.7 + (i % 4) * 0.35, 0.8 + (i % 3) * 0.28);
        dummy.rotation.y = i * 1.1;
        dummy.updateMatrix();
        peaks.setMatrixAt(i, dummy.matrix);
      }
      peaks.computeBoundingSphere();
      this.scene.add(peaks);
    }

    const matPrimary = new THREE.MeshStandardMaterial({
      map: this.textures.primaryMap,
      bumpMap: this.textures.bumpMap,
      bumpScale: 0.05,
      roughness: t.surfaceStyle === 'monolith' ? 0.78 : 0.42,
      metalness: t.surfaceStyle === 'station' ? 0.58 : t.surfaceStyle === 'citadel' ? 0.45 : 0.18,
    });
    const matSecondary = new THREE.MeshStandardMaterial({
      map: this.textures.secondaryMap,
      bumpMap: this.textures.bumpMap,
      bumpScale: 0.04,
      roughness: 0.55,
      metalness: t.surfaceStyle === 'monolith' ? 0.35 : 0.62,
    });
    const matTrim = new THREE.MeshStandardMaterial({
      color: new THREE.Color(t.trimColor),
      roughness: 0.34,
      metalness: 0.72,
    });
    const matAccent = new THREE.MeshStandardMaterial({
      color: new THREE.Color(t.accentColor),
      roughness: 0.28,
      metalness: 0.68,
      emissive: new THREE.Color(t.accentColor),
      emissiveIntensity: 0.18,
    });

    for (const b of this.map.blocks) {
      const mat =
        b.tint === 'secondary'
          ? matSecondary
          : b.tint === 'trim'
          ? matTrim
          : b.tint === 'accent'
          ? matAccent
          : matPrimary;

      if (b.kind === 'ramp') {
        const mesh = new THREE.Mesh(this.buildRampGeometry(b), mat);
        mesh.position.set(b.x, b.y, b.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
      } else {
        const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(b.x, b.y + b.h / 2, b.z);
        mesh.castShadow = b.kind !== 'floor';
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        // Glowing accent trim strip on pillars & platforms for high-craft Halo readability
        if (b.kind === 'pillar' || b.kind === 'bridge') {
          const stripGeo = new THREE.BoxGeometry(
            b.kind === 'pillar' ? b.w + 0.08 : b.w * 0.92,
            0.09,
            b.kind === 'pillar' ? b.d + 0.08 : 0.09
          );
          const stripMat = new THREE.MeshBasicMaterial({ color: t.accentColor });
          const strip = new THREE.Mesh(stripGeo, stripMat);
          strip.position.set(b.x, b.y + (b.kind === 'pillar' ? 2.4 : b.h + 0.05), b.z);
          this.scene.add(strip);
        }
      }
    }

    // Jump pads / grav-lifts
    for (const jp of this.map.jumpPads) {
      const pad = buildJumpPadModel(jp.radius);
      pad.position.set(jp.x, jp.y, jp.z);
      this.scene.add(pad);
      this.jumpPadMeshes.push(pad);
    }

    // King of the Hill zone beacon ring
    const hz = this.map.hillZone;
    const hillRing = new THREE.Mesh(
      new THREE.RingGeometry(hz.radius - 0.35, hz.radius, 36),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: this.cfg.playMode === 'multiplayer' && this.mpSnapshot?.mode === 'koth' ? 0.8 : 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    hillRing.rotation.x = -Math.PI / 2;
    hillRing.position.set(hz.x, hz.y + 0.08, hz.z);
    this.scene.add(hillRing);
    this.hillRingMesh = hillRing;

    // Weapon pickups on pedestals
    for (const pk of this.map.weaponPickups) {
      const group = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.72, 0.14, 14),
        matTrim
      );
      base.position.y = 0.07;
      group.add(base);

      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.03, 6, 20),
        new THREE.MeshBasicMaterial({ color: pk.weapon === 'sword' || pk.weapon === 'rail' ? 0x38bdf8 : 0xf59e0b })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.22;
      group.add(halo);

      const gunModel = buildViewmodel(pk.weapon);
      gunModel.scale.setScalar(1.35);
      gunModel.position.set(0, 0.92, 0);
      gunModel.name = 'floatingWeapon';
      group.add(gunModel);

      group.position.set(pk.x, pk.y - 0.1, pk.z);
      this.scene.add(group);
      this.pickups.push({
        id: pk.id,
        weapon: pk.weapon,
        x: pk.x,
        y: pk.y,
        z: pk.z,
        available: true,
        respawnTimer: 0,
        respawnSec: pk.respawnSec,
        group,
      });
    }
  }

  private createLocalPlayer(index: number, spawn: { x: number; y: number; z: number }): LocalPlayerState {
    const aspect =
      this.cfg.playMode === 'splitscreen'
        ? (this.container.clientWidth || 1280) / ((this.container.clientHeight || 720) / 2)
        : (this.container.clientWidth || 1280) / (this.container.clientHeight || 720);
    const camera = new THREE.PerspectiveCamera(72, aspect, 0.1, 420);

    const vmContainer = new THREE.Group();
    vmContainer.position.set(0.24, -0.22, -0.34);
    camera.add(vmContainer);

    const vmModels: Record<WeaponId, THREE.Group> = {
      br: buildViewmodel('br'),
      magnum: buildViewmodel('magnum'),
      plasma: buildViewmodel('plasma'),
      rail: buildViewmodel('rail'),
      sword: buildViewmodel('sword'),
    };
    (Object.keys(vmModels) as WeaponId[]).forEach((id) => {
      vmModels[id].visible = id === 'br';
      vmContainer.add(vmModels[id]);
    });

    const muzzleFlash = new THREE.PointLight(0xffcf70, 0, 8);
    muzzleFlash.position.set(0.2, -0.1, -1.0);
    camera.add(muzzleFlash);
    this.scene.add(camera);

    let thirdPerson: CharacterModelRefs | null = null;
    if (this.cfg.playMode === 'splitscreen') {
      thirdPerson = buildSpartanModel(index === 0 ? '#38bdf8' : '#f59e0b');
      thirdPerson.group.position.set(spawn.x, spawn.y, spawn.z);
      this.scene.add(thirdPerson.group);
    }

    const mag: Record<WeaponId, number> = {
      br: WEAPONS.br.magSize,
      magnum: WEAPONS.magnum.magSize,
      plasma: WEAPONS.plasma.magSize,
      rail: WEAPONS.rail.magSize,
      sword: WEAPONS.sword.magSize,
    };
    const reserve: Record<WeaponId, number> = {
      br: WEAPONS.br.reserveMax,
      magnum: WEAPONS.magnum.reserveMax,
      plasma: WEAPONS.plasma.reserveMax,
      rail: WEAPONS.rail.reserveMax,
      sword: WEAPONS.sword.reserveMax,
    };

    return {
      index,
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: index === 0 ? 0 : Math.PI,
      pitch: 0,
      grounded: true,
      crouching: false,
      shield: MAX_SHIELD,
      health: MAX_HEALTH,
      alive: true,
      respawnTimer: 0,
      lastDamagedAt: -10,
      lowBeepAt: 0,
      shieldWasFull: true,
      primaryWeapon: 'br',
      secondaryWeapon: 'magnum',
      activeSlot: 0,
      mag,
      reserve,
      heat: 0,
      overheated: false,
      reloadTimer: 0,
      fireCooldown: 0,
      burstLeft: 0,
      burstTimer: 0,
      meleeCooldown: 0,
      grenades: 3,
      grenadeCooldown: 0,
      zoomLevel: 0,
      spreadBloom: 0,
      bobTime: 0,
      recoilKick: 0,
      hitmarker: 'none',
      hitmarkerSeq: 0,
      hitmarkerTimer: 0,
      aimAssistLocked: false,
      damageDirRad: null,
      damageFlashSeq: 0,
      medal: null,
      medalSeq: 0,
      medalTimer: 0,
      recentKills: [],
      kills: 0,
      deaths: 0,
      score: 0,
      interactPrompt: null,
      usingController: false,
      controllerLabel: '',
      camera,
      vmContainer,
      vmModels,
      thirdPerson,
      muzzleFlash,
      prevZoomKey: false,
    };
  }

  private initPlayers(): void {
    const s0 = this.cfg.playMode === 'history' ? { x: 0, y: 2.3, z: 22 } : this.map.spawns[0];
    this.players.push(this.createLocalPlayer(0, s0));
    if (this.cfg.playMode === 'splitscreen') {
      const s1 = this.map.spawns[1] ?? { x: 19, y: 4, z: 0 };
      this.players.push(this.createLocalPlayer(1, s1));
    }
  }

  private getActiveWeapon(p: LocalPlayerState): WeaponId {
    return p.activeSlot === 0 ? p.primaryWeapon : p.secondaryWeapon;
  }

  private setActiveWeaponVisible(p: LocalPlayerState): void {
    const cur = this.getActiveWeapon(p);
    (Object.keys(p.vmModels) as WeaponId[]).forEach((id) => {
      p.vmModels[id].visible = id === cur && p.alive;
    });
  }

  // ---- Campaign (History Gamemode) ----
  private initCampaignChapter(): void {
    const ch = CAMPAIGN_CHAPTERS.find((c) => c.id === this.chapterId) ?? CAMPAIGN_CHAPTERS[0];
    this.waveIndex = 0;
    this.campaignElapsed = 0;
    this.campaignCompleted = false;
    this.campaignFailed = false;

    for (let i = 0; i < ch.beacons.length; i++) {
      const bp = ch.beacons[i];
      const group = buildBeaconModel();
      group.position.set(bp.x, bp.y, bp.z);
      this.scene.add(group);
      this.beacons.push({
        id: `beacon-${i}`,
        x: bp.x,
        y: bp.y,
        z: bp.z,
        hp: Math.round(130 * DIFFICULTY_SCALING[this.difficulty].enemyHp),
        maxHp: Math.round(130 * DIFFICULTY_SCALING[this.difficulty].enemyHp),
        alive: true,
        group,
      });
    }
    this.spawnWave(0);
  }

  private spawnWave(idx: number): void {
    const ch = CAMPAIGN_CHAPTERS.find((c) => c.id === this.chapterId) ?? CAMPAIGN_CHAPTERS[0];
    const wave = ch.waves[idx];
    if (!wave) return;
    this.commsSpeaker = wave.commsSpeaker;
    this.commsLine = wave.commsLine;
    this.commsTimer = 7.5;

    const scale = DIFFICULTY_SCALING[this.difficulty];
    wave.spawns.forEach((sp, i) => {
      const baseStats: Record<EnemyArchetype, { hp: number; shield: number }> = {
        skirmisher: { hp: 48, shield: 0 },
        vanguard: { hp: 62, shield: 36 },
        commander: { hp: 90, shield: 95 },
        sentinel: { hp: 66, shield: 28 },
        warden: { hp: 280, shield: 240 },
      };
      const st = baseStats[sp.type];
      const refs = buildEnemyModel(sp.type);
      refs.group.position.set(sp.pos.x, sp.pos.y, sp.pos.z);
      this.scene.add(refs.group);
      this.enemies.push({
        id: `ai-${idx}-${i}`,
        type: sp.type,
        x: sp.pos.x,
        y: sp.pos.y,
        z: sp.pos.z,
        vx: 0,
        vz: 0,
        yaw: 0,
        hp: st.hp * scale.enemyHp,
        maxHp: st.hp * scale.enemyHp,
        shield: st.shield * scale.enemyHp,
        maxShield: st.shield * scale.enemyHp,
        lastDamagedAt: -10,
        fireTimer: 0.9 + Math.random() * 1.1,
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        strafeTimer: 1.5 + Math.random() * 2,
        baseY: sp.pos.y,
        refs,
        alive: true,
      });
    });
  }

  // ---- Input Handlers ----
  private onKeyDown(e: KeyboardEvent): void {
    audioEngine.unlock();
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);

    const p0 = this.players[0];
    if (!p0) return;

    if (e.code === 'Escape') {
      this.paused = !this.paused;
      if (this.paused && document.pointerLockElement) document.exitPointerLock();
      this.pushHudSnapshot();
      return;
    }
    if (e.code === 'KeyR') this.startReload(p0);
    if (e.code === 'KeyQ' || e.code === 'Digit1' || e.code === 'Digit2') {
      if (e.code === 'Digit1') p0.activeSlot = 0;
      else if (e.code === 'Digit2') p0.activeSlot = 1;
      else p0.activeSlot = p0.activeSlot === 0 ? 1 : 0;
      p0.zoomLevel = 0;
      p0.reloadTimer = 0;
      this.setActiveWeaponVisible(p0);
    }
    if (e.code === 'KeyF' || e.code === 'KeyV') this.performMelee(p0);
    if (e.code === 'KeyG' || e.code === 'KeyE') this.throwGrenade(p0);
    if (e.code === 'KeyZ' || e.code === 'ShiftRight') this.cycleZoom(p0);
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.pointerLocked || this.paused) return;
    const p0 = this.players[0];
    if (!p0 || !p0.alive) return;
    const zoomScale = p0.zoomLevel > 0 ? 0.45 : 1.0;
    const sens = 0.0022 * zoomScale;
    p0.yaw -= e.movementX * sens;
    p0.pitch = Math.max(-1.42, Math.min(1.42, p0.pitch - e.movementY * sens));
  }

  private onMouseDown(e: MouseEvent): void {
    audioEngine.unlock();
    if (this.paused) return;
    if (!this.pointerLocked && this.cfg.playMode !== 'splitscreen') {
      this.requestPointerLock();
    }
    if (e.button === 0) this.mouseDown = true;
    if (e.button === 2) {
      this.cycleZoom(this.players[0]);
    }
  }

  private onMouseUp(e: MouseEvent): void {
    if (e.button === 0) this.mouseDown = false;
  }

  private onWheel(): void {
    const p0 = this.players[0];
    if (!p0 || this.paused) return;
    p0.activeSlot = p0.activeSlot === 0 ? 1 : 0;
    p0.zoomLevel = 0;
    p0.reloadTimer = 0;
    this.setActiveWeaponVisible(p0);
  }

  private onPointerLockChange(): void {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.pushHudSnapshot();
  }

  private onResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    const aspect = this.cfg.playMode === 'splitscreen' ? w / Math.max(1, h / 2) : w / Math.max(1, h);
    this.players.forEach((p) => {
      p.camera.aspect = aspect;
      p.camera.updateProjectionMatrix();
    });
  }

  public requestPointerLock(): void {
    audioEngine.unlock();
    if (this.paused) {
      this.paused = false;
    }
    if (this.renderer.domElement.requestPointerLock) {
      try {
        const res = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Safe in iframe environments without pointer lock
      }
    }
    this.pushHudSnapshot();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused && document.pointerLockElement) document.exitPointerLock();
    this.pushHudSnapshot();
  }

  // ---- Multiplayer WebSocket events ----
  public applyRoomSnapshot(snapshot: RoomSnapshot): void {
    this.mpSnapshot = snapshot;
    if (this.hillRingMesh) {
      (this.hillRingMesh.material as THREE.MeshBasicMaterial).opacity =
        snapshot.mode === 'koth' ? 0.85 : 0.0;
    }
    // Sync pickup states
    for (const pkState of snapshot.pickups) {
      const pv = this.pickups.find((p) => p.id === pkState.id);
      if (pv) {
        pv.available = pkState.available;
        pv.group.visible = pkState.available;
      }
    }
    // Sync local player authoritative health/shield/alive
    const localId = this.cfg.mpLocalPlayerId;
    const me = snapshot.players.find((pl) => pl.id === localId);
    if (me && this.players[0]) {
      const p0 = this.players[0];
      const wasAlive = p0.alive;
      p0.shield = me.shield;
      p0.health = me.health;
      p0.kills = me.kills;
      p0.deaths = me.deaths;
      p0.score = me.score;
      p0.alive = me.alive;
      p0.respawnTimer = me.alive ? 0 : Math.max(0, (me.respawnAt - Date.now()) / 1000);
      if (!wasAlive && me.alive) {
        p0.x = me.x;
        p0.y = me.y;
        p0.z = me.z;
        p0.vx = 0;
        p0.vy = 0;
        p0.vz = 0;
        this.setActiveWeaponVisible(p0);
      }
      if (wasAlive && !me.alive) {
        this.setActiveWeaponVisible(p0);
      }
    }
    // Sync remote visuals
    const seen = new Set<string>();
    for (const rp of snapshot.players) {
      if (rp.id === localId) continue;
      seen.add(rp.id);
      let rv = this.remoteVisuals.get(rp.id);
      if (!rv) {
        const refs = buildSpartanModel(rp.color);
        refs.group.position.set(rp.x, rp.y, rp.z);
        this.scene.add(refs.group);
        rv = {
          id: rp.id,
          refs,
          targetX: rp.x,
          targetY: rp.y,
          targetZ: rp.z,
          targetYaw: rp.yaw,
          curX: rp.x,
          curY: rp.y,
          curZ: rp.z,
          curYaw: rp.yaw,
          team: rp.team,
          color: rp.color,
          damagedAt: rp.damagedAt,
          alive: rp.alive,
        };
        this.remoteVisuals.set(rp.id, rv);
      } else {
        rv.targetX = rp.x;
        rv.targetY = rp.y;
        rv.targetZ = rp.z;
        rv.targetYaw = rp.yaw;
        rv.alive = rp.alive;
        rv.damagedAt = rp.damagedAt;
        rv.refs.group.visible = rp.alive;
      }
    }
    this.remoteVisuals.forEach((rv, id) => {
      if (!seen.has(id)) {
        this.scene.remove(rv.refs.group);
        this.remoteVisuals.delete(id);
      }
    });
  }

  public handleWsEvent(msg: ServerWsMessage): void {
    if (msg.type === 'room:state') {
      this.applyRoomSnapshot(msg.snapshot);
      return;
    }
    if (msg.type === 'event:shot' && msg.playerId !== this.cfg.mpLocalPlayerId) {
      this.spawnTracer(
        new THREE.Vector3(msg.ox, msg.oy, msg.oz),
        new THREE.Vector3(msg.tx, msg.ty, msg.tz),
        WEAPONS[msg.weapon].tracerColor,
        msg.weapon === 'rail' ? 0.08 : 0.03
      );
      audioEngine.playShot(msg.weapon, 0.35);
      return;
    }
    if (msg.type === 'event:grenade') {
      this.spawnExplosion(msg.x, msg.y, msg.z, 5.2);
      audioEngine.playExplosion();
      return;
    }
    if (msg.type === 'event:hit') {
      const p0 = this.players[0];
      if (!p0) return;
      if (msg.attackerId === this.cfg.mpLocalPlayerId) {
        p0.hitmarker = msg.killed ? 'kill' : msg.headshot ? 'headshot' : 'normal';
        p0.hitmarkerSeq += 1;
        p0.hitmarkerTimer = 0.28;
        audioEngine.playHit(msg.headshot, msg.killed);
        if (msg.killed) this.registerKillMedal(p0, msg.headshot);
      }
      if (msg.victimId === this.cfg.mpLocalPlayerId) {
        p0.lastDamagedAt = this.animTime;
        p0.damageDirRad = msg.dirRad ?? 0;
        p0.damageFlashSeq += 1;
        const gs = this.cfg.getGamepadSettings();
        if (p0.usingController) this.gamepadMgr.rumble(gs.p1Slot, 0.5, 0.75, 160, gs.vibration);
      }
    }
  }

  private registerKillMedal(p: LocalPlayerState, headshot: boolean): void {
    p.recentKills.push(this.animTime);
    p.recentKills = p.recentKills.filter((t) => this.animTime - t < 4.5);
    if (p.recentKills.length >= 3) p.medal = 'Triple Kill';
    else if (p.recentKills.length === 2) p.medal = 'Double Kill';
    else if (headshot) p.medal = 'Headshot';
    else p.medal = 'Elimination';
    p.medalSeq += 1;
    p.medalTimer = 2.0;
  }

  // ---- Actions ----
  private cycleZoom(p: LocalPlayerState): void {
    if (!p || !p.alive) return;
    const w = WEAPONS[this.getActiveWeapon(p)];
    if (w.isMelee) return;
    if (w.id === 'rail') {
      p.zoomLevel = p.zoomLevel === 0 ? 1 : p.zoomLevel === 1 ? 2 : 0;
    } else {
      p.zoomLevel = p.zoomLevel === 0 ? 1 : 0;
    }
  }

  private startReload(p: LocalPlayerState): void {
    const wid = this.getActiveWeapon(p);
    const def = WEAPONS[wid];
    if (def.isHeatBased || def.isMelee || p.reloadTimer > 0) return;
    if (p.mag[wid] >= def.magSize || p.reserve[wid] <= 0) return;
    p.reloadTimer = def.reloadMs / 1000;
    p.zoomLevel = 0;
  }

  private throwGrenade(p: LocalPlayerState): void {
    if (!p.alive || p.grenades <= 0 || p.grenadeCooldown > 0) return;
    p.grenades -= 1;
    p.grenadeCooldown = 0.85;
    p.camera.getWorldDirection(_tmpDir);
    const ox = p.x + _tmpDir.x * 0.9;
    const oy = p.y + EYE_HEIGHT - 0.15 + _tmpDir.y * 0.5;
    const oz = p.z + _tmpDir.z * 0.9;
    const vx = _tmpDir.x * 21 + p.vx * 0.35;
    const vy = _tmpDir.y * 17 + 5.8;
    const vz = _tmpDir.z * 21 + p.vz * 0.35;

    if (this.cfg.playMode === 'multiplayer' && this.cfg.sendWs) {
      this.cfg.sendWs({ type: 'player:grenade', ox, oy, oz, vx, vy, vz });
    }

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    mesh.position.set(ox, oy, oz);
    this.scene.add(mesh);
    this.grenades.push({ x: ox, y: oy, z: oz, vx, vy, vz, timer: 1.45, ownerIndex: p.index, mesh });
  }

  private performMelee(p: LocalPlayerState): void {
    if (!p.alive || p.meleeCooldown > 0) return;
    const wid = this.getActiveWeapon(p);
    const isSword = wid === 'sword';
    p.meleeCooldown = isSword ? 0.58 : 0.65;
    p.recoilKick = isSword ? 1.0 : 0.85;
    audioEngine.playShot('sword', 0.85);

    p.camera.getWorldDirection(_tmpDir);
    const maxDist = isSword ? 7.6 : 3.9;
    const ox = p.x;
    const oy = p.y + EYE_HEIGHT;
    const oz = p.z;

    if (this.cfg.playMode === 'history') {
      let best: AiEnemy | null = null;
      let bestD = maxDist;
      for (const en of this.enemies) {
        if (!en.alive) continue;
        const dx = en.x - ox;
        const dy = en.y + 1.0 - oy;
        const dz = en.z - oz;
        const d = Math.hypot(dx, dy, dz);
        if (d < bestD) {
          const dot = (dx * _tmpDir.x + dy * _tmpDir.y + dz * _tmpDir.z) / Math.max(0.01, d);
          if (dot > 0.72) {
            bestD = d;
            best = en;
          }
        }
      }
      if (best) {
        if (isSword) {
          p.vx += ((best.x - p.x) / bestD) * 18;
          p.vz += ((best.z - p.z) / bestD) * 18;
        }
        this.damageEnemy(p, best, isSword ? 220 : 75, false, true);
      }
      return;
    }

    if (this.cfg.playMode === 'splitscreen') {
      const other = this.players[p.index === 0 ? 1 : 0];
      if (other && other.alive) {
        const d = Math.hypot(other.x - ox, other.y + 1.0 - oy, other.z - oz);
        if (d < maxDist) {
          this.damageLocalPlayer(other, isSword ? 190 : 72, p.index, false);
        }
      }
      return;
    }

    if (this.cfg.playMode === 'multiplayer' && this.cfg.sendWs) {
      let bestId: string | null = null;
      let bestD = maxDist;
      this.remoteVisuals.forEach((rv) => {
        if (!rv.alive) return;
        const d = Math.hypot(rv.curX - ox, rv.curY + 1.0 - oy, rv.curZ - oz);
        if (d < bestD) {
          const dot =
            ((rv.curX - ox) * _tmpDir.x + (rv.curY + 1 - oy) * _tmpDir.y + (rv.curZ - oz) * _tmpDir.z) /
            Math.max(0.01, d);
          if (dot > 0.68) {
            bestD = d;
            bestId = rv.id;
          }
        }
      });
      if (bestId) {
        this.cfg.sendWs({ type: 'player:melee', targetId: bestId });
      }
    }
  }

  private fireSingleShot(p: LocalPlayerState): void {
    const wid = this.getActiveWeapon(p);
    const def = WEAPONS[wid];
    if (def.isMelee) {
      this.performMelee(p);
      return;
    }
    if (def.isHeatBased) {
      if (p.overheated) return;
      p.heat = Math.min(100, p.heat + 10.5);
      if (p.heat >= 100) p.overheated = true;
    } else {
      if (p.mag[wid] <= 0) {
        this.startReload(p);
        return;
      }
      p.mag[wid] -= 1;
    }

    p.recoilKick = wid === 'rail' ? 1.0 : wid === 'br' ? 0.42 : 0.3;
    p.spreadBloom = Math.min(0.045, p.spreadBloom + 0.008);
    p.muzzleFlash.intensity = 4.2;
    p.muzzleFlash.color.set(def.tracerColor);
    audioEngine.playShot(wid, 0.9);

    const gs = this.cfg.getGamepadSettings();
    if (p.usingController) {
      const slot = p.index === 0 ? gs.p1Slot : gs.p2Slot;
      this.gamepadMgr.rumble(slot, 0.25, wid === 'rail' ? 0.8 : 0.38, wid === 'rail' ? 130 : 60, gs.vibration);
    }

    p.camera.getWorldDirection(_tmpDir);
    // Slight spread jitter
    const spread = def.spreadRad + p.spreadBloom * 0.4;
    const dx = _tmpDir.x + (Math.random() - 0.5) * spread;
    const dy = _tmpDir.y + (Math.random() - 0.5) * spread;
    const dz = _tmpDir.z + (Math.random() - 0.5) * spread;
    const len = Math.hypot(dx, dy, dz) || 1;
    const ndx = dx / len;
    const ndy = dy / len;
    const ndz = dz / len;

    const ox = p.camera.position.x;
    const oy = p.camera.position.y;
    const oz = p.camera.position.z;
    const wallDist = lineOfSightDistance(this.map, ox, oy, oz, ndx, ndy, ndz, def.range);

    let hitDist = wallDist;
    let targetId: string | undefined;
    let isHeadshot = false;

    if (this.cfg.playMode === 'history') {
      // Check beacons first
      let hitBeacon: CampaignBeacon | null = null;
      for (const b of this.beacons) {
        if (!b.alive) continue;
        const d = this.raySphereDist(ox, oy, oz, ndx, ndy, ndz, b.x, b.y + 1.9, b.z, 1.35);
        if (d !== null && d < hitDist) {
          hitDist = d;
          hitBeacon = b;
        }
      }
      let hitEnemy: AiEnemy | null = null;
      for (const en of this.enemies) {
        if (!en.alive) continue;
        const scale = en.type === 'warden' ? 1.55 : en.type === 'commander' ? 1.18 : 0.92;
        const headY = en.y + 1.55 * scale;
        const hd = this.raySphereDist(ox, oy, oz, ndx, ndy, ndz, en.x, headY, en.z, 0.44 * scale);
        if (hd !== null && hd < hitDist) {
          hitDist = hd;
          hitEnemy = en;
          hitBeacon = null;
          isHeadshot = true;
          continue;
        }
        const bd = this.raySphereDist(ox, oy, oz, ndx, ndy, ndz, en.x, en.y + 0.95 * scale, en.z, 0.72 * scale);
        if (bd !== null && bd < hitDist) {
          hitDist = bd;
          hitEnemy = en;
          hitBeacon = null;
          isHeadshot = false;
        }
      }
      if (hitEnemy) {
        this.damageEnemy(p, hitEnemy, def.damage, isHeadshot, false);
      } else if (hitBeacon) {
        hitBeacon.hp -= def.damage;
        p.hitmarker = 'normal';
        p.hitmarkerSeq += 1;
        p.hitmarkerTimer = 0.2;
        audioEngine.playHit(false, hitBeacon.hp <= 0);
        if (hitBeacon.hp <= 0) {
          hitBeacon.alive = false;
          this.scene.remove(hitBeacon.group);
          this.spawnExplosion(hitBeacon.x, hitBeacon.y + 1.8, hitBeacon.z, 5.5);
          audioEngine.playExplosion();
          p.score += Math.round(250 * DIFFICULTY_SCALING[this.difficulty].scoreMult);
          p.medal = 'Beacon Shattered';
          p.medalSeq += 1;
          p.medalTimer = 2.2;
        }
      }
    } else if (this.cfg.playMode === 'splitscreen') {
      const other = this.players[p.index === 0 ? 1 : 0];
      if (other && other.alive) {
        const hd = this.raySphereDist(ox, oy, oz, ndx, ndy, ndz, other.x, other.y + 1.56, other.z, 0.42);
        const bd = this.raySphereDist(ox, oy, oz, ndx, ndy, ndz, other.x, other.y + 0.98, other.z, 0.68);
        if (hd !== null && hd < hitDist) {
          hitDist = hd;
          isHeadshot = true;
          this.damageLocalPlayer(other, def.damage * def.headshotMult, p.index, true);
        } else if (bd !== null && bd < hitDist) {
          hitDist = bd;
          this.damageLocalPlayer(other, def.damage, p.index, false);
        }
      }
    } else if (this.cfg.playMode === 'multiplayer') {
      this.remoteVisuals.forEach((rv) => {
        if (!rv.alive) return;
        const hd = this.raySphereDist(ox, oy, oz, ndx, ndy, ndz, rv.curX, rv.curY + 1.56, rv.curZ, 0.44);
        if (hd !== null && hd < hitDist) {
          hitDist = hd;
          targetId = rv.id;
          isHeadshot = true;
          return;
        }
        const bd = this.raySphereDist(ox, oy, oz, ndx, ndy, ndz, rv.curX, rv.curY + 0.98, rv.curZ, 0.72);
        if (bd !== null && bd < hitDist) {
          hitDist = bd;
          targetId = rv.id;
          isHeadshot = false;
        }
      });
      if (this.cfg.sendWs) {
        this.cfg.sendWs({
          type: 'player:fire',
          weapon: wid,
          ox,
          oy,
          oz,
          dx: ndx,
          dy: ndy,
          dz: ndz,
          targetId,
          headshot: isHeadshot,
        });
      }
    }

    // Muzzle visual tracer offset slightly right/down
    const muzzleObj = p.vmModels[wid].getObjectByName('muzzle');
    const startPos = _tmpVec.set(ox + ndx * 0.6, oy - 0.12, oz + ndz * 0.6);
    if (muzzleObj) {
      muzzleObj.getWorldPosition(startPos);
    }
    const endPos = new THREE.Vector3(ox + ndx * hitDist, oy + ndy * hitDist, oz + ndz * hitDist);
    this.spawnTracer(startPos.clone(), endPos, def.tracerColor, wid === 'rail' ? 0.085 : wid === 'plasma' ? 0.055 : 0.025);
  }

  private raySphereDist(
    ox: number, oy: number, oz: number,
    dx: number, dy: number, dz: number,
    cx: number, cy: number, cz: number,
    radius: number
  ): number | null {
    const ocx = ox - cx;
    const ocy = oy - cy;
    const ocz = oz - cz;
    const b = ocx * dx + ocy * dy + ocz * dz;
    const c = ocx * ocx + ocy * ocy + ocz * ocz - radius * radius;
    const disc = b * b - c;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    return t > 0.1 ? t : null;
  }

  private damageEnemy(
    p: LocalPlayerState,
    en: AiEnemy,
    rawDmg: number,
    headshot: boolean,
    melee: boolean
  ): void {
    const wid = this.getActiveWeapon(p);
    const shieldMult = melee ? 1.5 : WEAPONS[wid].shieldMult;
    let rem = rawDmg;
    if (en.shield > 0) {
      const sd = rem * shieldMult;
      if (sd >= en.shield) {
        rem = (sd - en.shield) / shieldMult;
        en.shield = 0;
      } else {
        en.shield -= sd;
        rem = 0;
      }
      (en.refs.shieldShell.material as THREE.MeshBasicMaterial).opacity = 0.62;
    }
    if (rem > 0) {
      const mult = headshot && !melee ? WEAPONS[wid].headshotMult : 1;
      en.hp -= rem * mult;
    }
    en.lastDamagedAt = this.animTime;
    const killed = en.hp <= 0;
    p.hitmarker = killed ? 'kill' : headshot ? 'headshot' : 'normal';
    p.hitmarkerSeq += 1;
    p.hitmarkerTimer = 0.25;
    audioEngine.playHit(headshot, killed);

    if (killed) {
      en.alive = false;
      this.scene.remove(en.refs.group);
      this.spawnExplosion(en.x, en.y + 1.0, en.z, en.type === 'warden' ? 5.2 : 2.1);
      p.kills += 1;
      const basePts = en.type === 'warden' ? 600 : en.type === 'commander' ? 200 : en.type === 'vanguard' ? 120 : 80;
      p.score += Math.round(basePts * DIFFICULTY_SCALING[this.difficulty].scoreMult);
      this.registerKillMedal(p, headshot);
    }
  }

  private damageLocalPlayer(victim: LocalPlayerState, dmg: number, attackerIndex: number | null, headshot: boolean): void {
    if (!victim.alive) return;
    const prevShield = victim.shield;
    let rem = dmg;
    if (victim.shield > 0) {
      if (rem >= victim.shield) {
        rem -= victim.shield;
        victim.shield = 0;
      } else {
        victim.shield -= rem;
        rem = 0;
      }
    }
    if (rem > 0) victim.health -= rem;
    victim.lastDamagedAt = this.animTime;
    victim.damageFlashSeq += 1;

    if (prevShield > 0 && victim.shield === 0) {
      audioEngine.playShieldBreak();
    }
    const gs = this.cfg.getGamepadSettings();
    if (victim.usingController) {
      const slot = victim.index === 0 ? gs.p1Slot : gs.p2Slot;
      this.gamepadMgr.rumble(slot, 0.55, 0.8, 170, gs.vibration);
    }

    if (victim.health <= 0) {
      victim.health = 0;
      victim.shield = 0;
      victim.alive = false;
      victim.deaths += 1;
      this.setActiveWeaponVisible(victim);

      if (this.cfg.playMode === 'history') {
        this.campaignFailed = true;
        this.cfg.onCampaignFinish?.(this.chapterId, false, this.campaignElapsed, victim.score);
      } else if (this.cfg.playMode === 'splitscreen') {
        victim.respawnTimer = 2.6;
        if (attackerIndex !== null && attackerIndex !== victim.index) {
          this.splitKills[attackerIndex] += 1;
          const attacker = this.players[attackerIndex];
          attacker.kills = this.splitKills[attackerIndex];
          this.registerKillMedal(attacker, headshot);
          audioEngine.playHit(headshot, true);
          this.splitKillFeed.push({
            id: `${Date.now()}`,
            killer: `Player ${attackerIndex + 1}`,
            victim: `Player ${victim.index + 1}`,
            weapon: this.getActiveWeapon(attacker),
            headshot,
            timestamp: Date.now(),
          });
          if (this.splitKillFeed.length > 5) this.splitKillFeed.shift();
          if (this.splitKills[attackerIndex] >= 10) {
            this.splitWinner = `Player ${attackerIndex + 1}`;
          }
        }
      }
    } else if (attackerIndex !== null && this.players[attackerIndex]) {
      const att = this.players[attackerIndex];
      att.hitmarker = headshot ? 'headshot' : 'normal';
      att.hitmarkerSeq += 1;
      att.hitmarkerTimer = 0.22;
      audioEngine.playHit(headshot, false);
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, hex: string, thickness: number): void {
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 0.2) return;
    const geo = new THREE.CylinderGeometry(thickness, thickness * 0.6, len, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).addScaledVector(dir, 0.5);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.11, maxLife: 0.11 });
  }

  private spawnExplosion(x: number, y: number, z: number, radius: number): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 14, 14),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      })
    );
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.18);
    this.scene.add(mesh);
    this.explosions.push({ mesh, life: 0.38, maxLife: 0.38 });
  }

  // ---- Main Simulation Tick ----
  private updatePlayer(p: LocalPlayerState, dt: number): void {
    const gs = this.cfg.getGamepadSettings();
    const gpSlot = p.index === 0 ? gs.p1Slot : gs.p2Slot;
    const gp = this.gamepadMgr.pollSlot(gpSlot, gs);
    p.usingController = gp.connected;
    p.controllerLabel = gp.label;

    if (gp.pausePressed && p.index === 0) {
      this.setPaused(!this.paused);
    }

    if (!p.alive) {
      if (this.cfg.playMode === 'splitscreen') {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          const sp = this.map.spawns[Math.floor(Math.random() * this.map.spawns.length)];
          p.x = sp.x;
          p.y = sp.y;
          p.z = sp.z;
          p.vx = 0;
          p.vy = 0;
          p.vz = 0;
          p.shield = MAX_SHIELD;
          p.health = MAX_HEALTH;
          p.alive = true;
          p.grenades = 2;
          this.setActiveWeaponVisible(p);
        }
      }
      return;
    }

    // Read movement input (KBM for P0 in non-splitscreen, or fallback; Gamepad always supported!)
    let moveX = gp.moveX;
    let moveY = gp.moveY;
    let jumpPressed = gp.jumpPressed;
    let crouch = gp.crouch;
    let wantsFire = gp.fire;

    if (p.index === 0) {
      if (this.keys.has('KeyA') || (this.cfg.playMode !== 'splitscreen' && this.keys.has('ArrowLeft'))) moveX -= 1;
      if (this.keys.has('KeyD') || (this.cfg.playMode !== 'splitscreen' && this.keys.has('ArrowRight'))) moveX += 1;
      if (this.keys.has('KeyW') || (this.cfg.playMode !== 'splitscreen' && this.keys.has('ArrowUp'))) moveY -= 1;
      if (this.keys.has('KeyS') || (this.cfg.playMode !== 'splitscreen' && this.keys.has('ArrowDown'))) moveY += 1;
      if (this.keys.has('Space')) jumpPressed = true;
      if (this.keys.has('ControlLeft') || this.keys.has('KeyC')) crouch = true;
      if (this.mouseDown) wantsFire = true;
    } else {
      // Split-screen P2 optional keyboard fallback (Arrow keys + Enter) if only 1 gamepad connected
      if (!gp.connected) {
        if (this.keys.has('ArrowLeft')) p.yaw += dt * 2.1;
        if (this.keys.has('ArrowRight')) p.yaw -= dt * 2.1;
        if (this.keys.has('ArrowUp')) moveY -= 1;
        if (this.keys.has('ArrowDown')) moveY += 1;
        if (this.keys.has('Enter')) wantsFire = true;
      }
    }

    // Controller look with sticky aim-assist magnetism
    const zoomScale = p.zoomLevel > 0 ? 0.45 : 1.0;
    let aimAssist = false;
    if (gp.connected) {
      let yawRate = 3.1 * zoomScale;
      let pitchRate = 2.4 * zoomScale;
      // Subtle Halo-style sticky reticle slowdown when targeting an enemy
      aimAssist = this.checkAimAssistTarget(p);
      if (aimAssist) {
        yawRate *= 0.58;
        pitchRate *= 0.58;
      }
      p.yaw -= gp.lookX * yawRate * dt;
      p.pitch = Math.max(-1.42, Math.min(1.42, p.pitch - gp.lookY * pitchRate * dt));
    }
    p.aimAssistLocked = aimAssist;

    if (gp.meleePressed) this.performMelee(p);
    if (gp.reloadPressed) this.startReload(p);
    if (gp.switchWeaponPressed) {
      p.activeSlot = p.activeSlot === 0 ? 1 : 0;
      p.zoomLevel = 0;
      p.reloadTimer = 0;
      this.setActiveWeaponVisible(p);
    }
    if (gp.zoomPressed && !p.prevZoomKey) this.cycleZoom(p);
    p.prevZoomKey = gp.zoomPressed;
    if (gp.grenade) this.throwGrenade(p);

    // Horizontal movement
    p.crouching = crouch;
    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }
    const forwardX = -Math.sin(p.yaw);
    const forwardZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);

    const targetSpeed = p.crouching ? CROUCH_SPEED : MOVE_SPEED;
    const wishVx = (forwardX * -moveY + rightX * moveX) * targetSpeed;
    const wishVz = (forwardZ * -moveY + rightZ * moveX) * targetSpeed;
    const accel = p.grounded ? 14 : 4.2;
    p.vx = THREE.MathUtils.damp(p.vx, wishVx, accel, dt);
    p.vz = THREE.MathUtils.damp(p.vz, wishVz, accel, dt);

    if (jumpPressed && p.grounded) {
      p.vy = JUMP_VEL;
      p.grounded = false;
    }

    p.vy -= GRAVITY * dt;
    const nextX = p.x + p.vx * dt;
    const nextZ = p.z + p.vz * dt;
    const resolved = resolveHorizontalCollision(this.map, nextX, p.y, nextZ, PLAYER_RADIUS, p.crouching ? 1.25 : 1.85);
    p.x = resolved.x;
    p.z = resolved.z;
    p.y += p.vy * dt;

    const groundY = getSurfaceHeightAt(this.map, p.x, p.z, p.y);
    if (p.y <= groundY) {
      p.y = groundY;
      p.vy = 0;
      p.grounded = true;
    } else if (p.y - groundY > 0.25) {
      p.grounded = false;
    }

    // Jump pads / grav-lifts
    for (const jp of this.map.jumpPads) {
      if (Math.hypot(p.x - jp.x, p.z - jp.z) < jp.radius && Math.abs(p.y - jp.y) < 1.2) {
        p.vy = jp.vy;
        p.vx += jp.vx;
        p.vz += jp.vz;
        p.grounded = false;
        audioEngine.playJumpPad();
      }
    }

    // Weapon pickups
    let prompt: string | null = null;
    for (const pv of this.pickups) {
      if (!pv.available) {
        if (this.cfg.playMode !== 'multiplayer') {
          pv.respawnTimer -= dt;
          if (pv.respawnTimer <= 0) {
            pv.available = true;
            pv.group.visible = true;
          }
        }
        continue;
      }
      const dist = Math.hypot(p.x - pv.x, p.z - pv.z);
      if (dist < 2.2 && Math.abs(p.y - pv.y) < 2.0) {
        prompt = `Picked up ${WEAPONS[pv.weapon].name}`;
        if (this.cfg.playMode === 'multiplayer' && this.cfg.sendWs) {
          this.cfg.sendWs({ type: 'pickup:claim', pickupId: pv.id });
        } else {
          pv.available = false;
          pv.respawnTimer = pv.respawnSec;
          pv.group.visible = false;
        }
        if (p.activeSlot === 0) p.primaryWeapon = pv.weapon;
        else p.secondaryWeapon = pv.weapon;
        p.mag[pv.weapon] = WEAPONS[pv.weapon].magSize;
        p.reserve[pv.weapon] = WEAPONS[pv.weapon].reserveMax;
        this.setActiveWeaponVisible(p);
        audioEngine.playPickup();
      }
    }
    p.interactPrompt = prompt;

    // Timers
    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    if (p.meleeCooldown > 0) p.meleeCooldown -= dt;
    if (p.grenadeCooldown > 0) p.grenadeCooldown -= dt;
    if (p.hitmarkerTimer > 0) {
      p.hitmarkerTimer -= dt;
      if (p.hitmarkerTimer <= 0) p.hitmarker = 'none';
    }
    if (p.medalTimer > 0) {
      p.medalTimer -= dt;
      if (p.medalTimer <= 0) p.medal = null;
    }

    // Heat cooling for Arc Repeater
    const wid = this.getActiveWeapon(p);
    const wDef = WEAPONS[wid];
    if (p.heat > 0) {
      p.heat = Math.max(0, p.heat - (p.overheated ? 38 : 26) * dt);
      if (p.overheated && p.heat <= 15) p.overheated = false;
    }

    // Reloading
    if (p.reloadTimer > 0) {
      p.reloadTimer -= dt;
      if (p.reloadTimer <= 0) {
        const needed = wDef.magSize - p.mag[wid];
        const take = Math.min(needed, p.reserve[wid]);
        p.mag[wid] += take;
        p.reserve[wid] -= take;
      }
    }

    // Burst / Firing
    if (p.burstLeft > 0) {
      p.burstTimer -= dt;
      if (p.burstTimer <= 0) {
        this.fireSingleShot(p);
        p.burstLeft -= 1;
        p.burstTimer = wDef.burstDelayMs / 1000;
      }
    } else if (wantsFire && p.fireCooldown <= 0 && p.reloadTimer <= 0) {
      this.fireSingleShot(p);
      p.fireCooldown = wDef.fireCooldownMs / 1000;
      if (wDef.burstCount > 1) {
        p.burstLeft = wDef.burstCount - 1;
        p.burstTimer = wDef.burstDelayMs / 1000;
      }
    }

    // Local shield recharge (History & Splitscreen)
    if (this.cfg.playMode !== 'multiplayer') {
      if (p.shield < MAX_SHIELD && this.animTime - p.lastDamagedAt >= SHIELD_DELAY) {
        p.shield = Math.min(MAX_SHIELD, p.shield + SHIELD_RATE * dt);
        if (p.shield >= MAX_SHIELD && !p.shieldWasFull) {
          p.shieldWasFull = true;
          audioEngine.playShieldRecharge();
        }
      }
      if (p.shield < 20) {
        p.shieldWasFull = false;
        if (this.animTime - p.lowBeepAt > 0.65) {
          p.lowBeepAt = this.animTime;
          audioEngine.playLowShieldBeep();
        }
      }
    }

    // Camera transform + weapon bob/recoil/FOV damping
    const targetEyeY = p.y + (p.crouching ? CROUCH_HEIGHT : EYE_HEIGHT);
    const speed = Math.hypot(p.vx, p.vz);
    if (p.grounded && speed > 0.6) p.bobTime += dt * speed * 1.1;
    const bobOffset = p.grounded ? Math.sin(p.bobTime) * 0.032 * Math.min(1, speed / 7) : 0;

    p.camera.position.set(p.x, targetEyeY + bobOffset, p.z);
    p.camera.rotation.order = 'YXZ';
    p.camera.rotation.y = p.yaw;
    p.camera.rotation.x = p.pitch;

    const targetFov = p.zoomLevel === 2 ? 20 : p.zoomLevel === 1 ? wDef.zoomFov : 72;
    p.camera.fov = THREE.MathUtils.damp(p.camera.fov, targetFov, 14, dt);
    p.camera.updateProjectionMatrix();

    p.recoilKick = THREE.MathUtils.damp(p.recoilKick, 0, 14, dt);
    p.spreadBloom = THREE.MathUtils.damp(p.spreadBloom, 0, 8, dt);
    p.muzzleFlash.intensity = THREE.MathUtils.damp(p.muzzleFlash.intensity, 0, 22, dt);

    p.vmContainer.position.set(
      0.24 + Math.cos(p.bobTime * 0.5) * 0.01,
      -0.22 - Math.abs(Math.sin(p.bobTime * 0.5)) * 0.012 + (p.reloadTimer > 0 ? -0.14 : 0),
      -0.34 + p.recoilKick * 0.09
    );
    p.vmContainer.rotation.x = p.recoilKick * 0.14 + (p.reloadTimer > 0 ? -0.35 : 0);
    p.vmContainer.visible = p.zoomLevel === 0 && p.alive;

    // Update splitscreen third-person body
    if (p.thirdPerson) {
      p.thirdPerson.group.visible = p.alive;
      p.thirdPerson.group.position.set(p.x, p.y, p.z);
      p.thirdPerson.group.rotation.y = p.yaw;
      const swing = Math.sin(p.bobTime) * Math.min(0.45, speed * 0.05);
      p.thirdPerson.leftLeg.rotation.x = swing;
      p.thirdPerson.rightLeg.rotation.x = -swing;
    }
  }

  private checkAimAssistTarget(p: LocalPlayerState): boolean {
    p.camera.getWorldDirection(_tmpDir);
    const ox = p.camera.position.x;
    const oy = p.camera.position.y;
    const oz = p.camera.position.z;
    const check = (tx: number, ty: number, tz: number) => {
      const dx = tx - ox;
      const dy = ty - oy;
      const dz = tz - oz;
      const d = Math.hypot(dx, dy, dz);
      if (d > 75 || d < 0.5) return false;
      const dot = (dx * _tmpDir.x + dy * _tmpDir.y + dz * _tmpDir.z) / d;
      return dot > 0.992;
    };
    if (this.cfg.playMode === 'history') {
      return this.enemies.some((en) => en.alive && check(en.x, en.y + 1.1, en.z));
    }
    if (this.cfg.playMode === 'splitscreen') {
      const o = this.players[p.index === 0 ? 1 : 0];
      return Boolean(o && o.alive && check(o.x, o.y + 1.1, o.z));
    }
    let found = false;
    this.remoteVisuals.forEach((rv) => {
      if (rv.alive && check(rv.curX, rv.curY + 1.1, rv.curZ)) found = true;
    });
    return found;
  }

  private updateCampaignAI(dt: number): void {
    const p = this.players[0];
    if (!p || this.campaignCompleted || this.campaignFailed) return;
    this.campaignElapsed += dt;
    if (this.commsTimer > 0) {
      this.commsTimer -= dt;
      if (this.commsTimer <= 0) {
        this.commsLine = null;
        this.commsSpeaker = null;
      }
    }

    const scale = DIFFICULTY_SCALING[this.difficulty];
    let aliveCount = 0;

    for (const en of this.enemies) {
      if (!en.alive) continue;
      aliveCount += 1;

      const dx = p.x - en.x;
      const dz = p.z - en.z;
      const dist = Math.hypot(dx, dz) || 1;
      en.yaw = Math.atan2(-dx, -dz);

      // Shield recharge on commanders & warden
      if (en.shield < en.maxShield && this.animTime - en.lastDamagedAt > 4.2) {
        en.shield = Math.min(en.maxShield, en.shield + 20 * dt);
      }
      const shMat = en.refs.shieldShell.material as THREE.MeshBasicMaterial;
      if (shMat.opacity > 0) shMat.opacity = Math.max(0, shMat.opacity - dt * 2.2);

      // Strafe & advance behavior
      en.strafeTimer -= dt;
      if (en.strafeTimer <= 0) {
        en.strafeDir *= -1;
        en.strafeTimer = 1.4 + Math.random() * 2.2;
      }
      const desiredRange = en.type === 'skirmisher' ? 12 : en.type === 'warden' ? 10 : 16;
      const moveSpeed = en.type === 'skirmisher' ? 4.2 : en.type === 'warden' ? 3.8 : en.type === 'sentinel' ? 4.8 : 4.6;
      let mx = (-dz / dist) * en.strafeDir * moveSpeed * 0.65;
      let mz = (dx / dist) * en.strafeDir * moveSpeed * 0.65;
      if (dist > desiredRange + 3) {
        mx += (dx / dist) * moveSpeed;
        mz += (dz / dist) * moveSpeed;
      } else if (dist < desiredRange - 4) {
        mx -= (dx / dist) * moveSpeed * 0.6;
        mz -= (dz / dist) * moveSpeed * 0.6;
      }

      const next = resolveHorizontalCollision(this.map, en.x + mx * dt, en.y, en.z + mz * dt, 0.7, 1.8);
      en.x = next.x;
      en.z = next.z;
      if (en.type === 'sentinel') {
        en.y = en.baseY + Math.sin(this.animTime * 2.2 + en.x) * 0.55;
      } else {
        en.y = getSurfaceHeightAt(this.map, en.x, en.z, en.y);
      }

      en.refs.group.position.set(en.x, en.y, en.z);
      en.refs.group.rotation.y = en.yaw;
      const swing = Math.sin(this.animTime * 6 + en.x) * 0.3;
      en.refs.leftLeg.rotation.x = swing;
      en.refs.rightLeg.rotation.x = -swing;

      // Firing at player if line of sight
      en.fireTimer -= dt * scale.fireRate;
      if (en.fireTimer <= 0 && p.alive && dist < 44) {
        en.fireTimer = en.type === 'warden' ? 0.55 : en.type === 'commander' ? 0.75 : 1.1 + Math.random() * 0.6;
        const ox = en.x;
        const oy = en.y + 1.3;
        const oz = en.z;
        const tx = p.x;
        const ty = p.y + 1.2;
        const tz = p.z;
        const d3 = Math.hypot(tx - ox, ty - oy, tz - oz) || 1;
        const ndx = (tx - ox) / d3;
        const ndy = (ty - oy) / d3;
        const ndz = (tz - oz) / d3;
        const los = lineOfSightDistance(this.map, ox, oy, oz, ndx, ndy, ndz, d3);
        if (los >= d3 - 1.2) {
          this.spawnTracer(
            new THREE.Vector3(ox, oy, oz),
            new THREE.Vector3(tx, ty, tz),
            en.type === 'warden' ? '#fb7185' : en.type === 'sentinel' ? '#f59e0b' : '#38bdf8',
            0.06
          );
          const acc = Math.max(0.28, 0.78 - dist * 0.011);
          if (Math.random() < acc) {
            const baseDmg = en.type === 'warden' ? 16 : en.type === 'commander' ? 13 : 9;
            this.damageLocalPlayer(p, baseDmg * scale.enemyDmg, null, false);
          }
        }
      }
    }

    // Rotate beacons
    let beaconsLeft = 0;
    for (const b of this.beacons) {
      if (!b.alive) continue;
      beaconsLeft += 1;
      const core = b.group.getObjectByName('core');
      const r1 = b.group.getObjectByName('ring1');
      const r2 = b.group.getObjectByName('ring2');
      if (core) core.rotation.y += dt * 1.4;
      if (r1) r1.rotation.z += dt * 1.1;
      if (r2) r2.rotation.x += dt * 0.9;
    }

    // Check wave completion
    const ch = CAMPAIGN_CHAPTERS.find((c) => c.id === this.chapterId) ?? CAMPAIGN_CHAPTERS[0];
    if (aliveCount === 0) {
      if (this.waveIndex + 1 < ch.waves.length) {
        this.waveTransitionTimer += dt;
        if (this.waveTransitionTimer >= 1.8) {
          this.waveTransitionTimer = 0;
          this.waveIndex += 1;
          this.spawnWave(this.waveIndex);
        }
      } else if (beaconsLeft === 0) {
        this.campaignCompleted = true;
        saveCampaignRecord(this.chapterId, Math.round(this.campaignElapsed), p.score, this.difficulty);
        this.cfg.onCampaignFinish?.(this.chapterId, true, Math.round(this.campaignElapsed), p.score);
      } else if (!this.commsLine) {
        this.commsSpeaker = 'AI Relay';
        this.commsLine = `Destroy the remaining ${beaconsLeft} energy beacon${beaconsLeft > 1 ? 's' : ''} to secure the sector.`;
        this.commsTimer = 4.0;
      }
    }
  }

  private updateEffects(dt: number): void {
    // Pickups spin
    for (const pv of this.pickups) {
      if (!pv.available) continue;
      const w = pv.group.getObjectByName('floatingWeapon');
      if (w) {
        w.rotation.y += dt * 1.4;
        w.position.y = 0.88 + Math.sin(this.animTime * 2.5 + pv.x) * 0.08;
      }
    }
    // Jump pad pulse
    for (const jp of this.jumpPadMeshes) {
      const ring = jp.getObjectByName('ring');
      if (ring) {
        const s = 0.85 + Math.sin(this.animTime * 4) * 0.12;
        ring.scale.set(s, s, 1);
      }
    }
    // Remote player interpolation
    this.remoteVisuals.forEach((rv) => {
      rv.curX = THREE.MathUtils.damp(rv.curX, rv.targetX, 14, dt);
      rv.curY = THREE.MathUtils.damp(rv.curY, rv.targetY, 14, dt);
      rv.curZ = THREE.MathUtils.damp(rv.curZ, rv.targetZ, 14, dt);
      rv.curYaw = rv.targetYaw;
      rv.refs.group.position.set(rv.curX, rv.curY, rv.curZ);
      rv.refs.group.rotation.y = rv.curYaw;
      const sh = rv.refs.shieldShell.material as THREE.MeshBasicMaterial;
      const recentHit = Date.now() - rv.damagedAt < 260;
      sh.opacity = recentHit ? 0.55 : Math.max(0, sh.opacity - dt * 3);
    });
    // Tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.scene.remove(tr.mesh);
        tr.mesh.geometry.dispose();
        (tr.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (tr.mesh.material as THREE.MeshBasicMaterial).opacity = tr.life / tr.maxLife;
      }
    }
    // Explosions
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.life -= dt;
      if (ex.life <= 0) {
        this.scene.remove(ex.mesh);
        ex.mesh.geometry.dispose();
        (ex.mesh.material as THREE.Material).dispose();
        this.explosions.splice(i, 1);
      } else {
        const t = 1 - ex.life / ex.maxLife;
        ex.mesh.scale.setScalar(0.2 + t * 1.1);
        (ex.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      }
    }
    // Grenades
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.timer -= dt;
      g.vy -= GRAVITY * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      const gy = getSurfaceHeightAt(this.map, g.x, g.z, g.y);
      if (g.y < gy + 0.18) {
        g.y = gy + 0.18;
        g.vy = Math.abs(g.vy) * 0.36;
        g.vx *= 0.65;
        g.vz *= 0.65;
      }
      g.mesh.position.set(g.x, g.y, g.z);
      if (g.timer <= 0) {
        this.scene.remove(g.mesh);
        g.mesh.geometry.dispose();
        (g.mesh.material as THREE.Material).dispose();
        this.grenades.splice(i, 1);
        if (this.cfg.playMode !== 'multiplayer') {
          this.spawnExplosion(g.x, g.y, g.z, 5.5);
          audioEngine.playExplosion();
          const owner = this.players[g.ownerIndex];
          if (this.cfg.playMode === 'history' && owner) {
            for (const en of this.enemies) {
              if (!en.alive) continue;
              const d = Math.hypot(en.x - g.x, en.y + 0.8 - g.y, en.z - g.z);
              if (d < 7.8) this.damageEnemy(owner, en, 175 * (1 - d / 7.8), false, false);
            }
            for (const b of this.beacons) {
              if (!b.alive) continue;
              const d = Math.hypot(b.x - g.x, b.y + 1.5 - g.y, b.z - g.z);
              if (d < 7.8) {
                b.hp -= 160 * (1 - d / 7.8);
                if (b.hp <= 0) {
                  b.alive = false;
                  this.scene.remove(b.group);
                }
              }
            }
          } else if (this.cfg.playMode === 'splitscreen') {
            for (const target of this.players) {
              const d = Math.hypot(target.x - g.x, target.y + 0.8 - g.y, target.z - g.z);
              if (d < 7.2) {
                this.damageLocalPlayer(target, 160 * (1 - d / 7.2), g.ownerIndex, false);
              }
            }
          }
        }
      }
    }
  }

  private buildRadarBlips(p: LocalPlayerState): RadarBlip[] {
    const blips: RadarBlip[] = [];
    const maxR = 26;
    const cosY = Math.cos(p.yaw);
    const sinY = Math.sin(p.yaw);
    const push = (wx: number, wz: number, kind: RadarBlip['kind']) => {
      const rx = wx - p.x;
      const rz = wz - p.z;
      const d = Math.hypot(rx, rz);
      if (d > maxR) return;
      const localX = rx * cosY - rz * sinY;
      const localZ = rx * sinY + rz * cosY;
      blips.push({ dx: localX / maxR, dz: localZ / maxR, kind });
    };

    if (this.cfg.playMode === 'history') {
      this.enemies.forEach((e) => e.alive && push(e.x, e.z, 'enemy'));
      this.beacons.forEach((b) => b.alive && push(b.x, b.z, 'objective'));
    } else if (this.cfg.playMode === 'splitscreen') {
      const other = this.players[p.index === 0 ? 1 : 0];
      if (other && other.alive) push(other.x, other.z, 'enemy');
    } else if (this.mpSnapshot) {
      const me = this.mpSnapshot.players.find((pl) => pl.id === this.cfg.mpLocalPlayerId);
      this.mpSnapshot.players.forEach((rp) => {
        if (!rp.alive || rp.id === this.cfg.mpLocalPlayerId) return;
        const isAlly = this.mpSnapshot?.mode === 'team_slayer' && me && rp.team === me.team;
        push(rp.x, rp.z, isAlly ? 'ally' : 'enemy');
      });
      if (this.mpSnapshot.mode === 'koth') {
        push(this.map.hillZone.x, this.map.hillZone.z, 'objective');
      }
    }
    return blips;
  }

  private pushHudSnapshot(): void {
    const playersHud: PlayerHudState[] = this.players.map((p) => {
      const wid = this.getActiveWeapon(p);
      return {
        playerIndex: p.index,
        health: Math.round(p.health),
        maxHealth: MAX_HEALTH,
        shield: Math.round(p.shield),
        maxShield: MAX_SHIELD,
        shieldBroken: p.shield <= 0,
        shieldRecharging: p.shield < MAX_SHIELD && this.animTime - p.lastDamagedAt >= SHIELD_DELAY,
        weapon: wid,
        secondaryWeapon: p.activeSlot === 0 ? p.secondaryWeapon : p.primaryWeapon,
        mag: p.mag[wid],
        reserve: p.reserve[wid],
        heat: Math.round(p.heat),
        overheated: p.overheated,
        reloading: p.reloadTimer > 0,
        grenades: p.grenades,
        zoomLevel: p.zoomLevel,
        spreadFactor: p.spreadBloom,
        hitmarker: p.hitmarker,
        hitmarkerSeq: p.hitmarkerSeq,
        aimAssistLocked: p.aimAssistLocked,
        damageDirRad: p.damageDirRad,
        damageFlashSeq: p.damageFlashSeq,
        medal: p.medal,
        medalSeq: p.medalSeq,
        alive: p.alive,
        respawnSec: Math.max(0, Math.ceil(p.respawnTimer)),
        radarBlips: this.buildRadarBlips(p),
        kills: p.kills,
        deaths: p.deaths,
        score: p.score,
        interactPrompt: p.interactPrompt,
        usingController: p.usingController,
        controllerLabel: p.controllerLabel,
      };
    });

    let campaign: CampaignHudInfo | null = null;
    if (this.cfg.playMode === 'history') {
      const ch = CAMPAIGN_CHAPTERS.find((c) => c.id === this.chapterId) ?? CAMPAIGN_CHAPTERS[0];
      const beaconsRemaining = this.beacons.filter((b) => b.alive).length;
      const enemiesRemaining = this.enemies.filter((e) => e.alive).length;
      campaign = {
        chapterId: ch.id,
        chapterTitle: ch.title,
        objectiveText: beaconsRemaining > 0 ? ch.objectiveLabel : 'Eliminate remaining hostiles',
        objectiveProgress: ch.beacons.length - beaconsRemaining,
        objectiveTotal: ch.beacons.length,
        enemiesRemaining,
        waveIndex: this.waveIndex + 1,
        totalWaves: ch.waves.length,
        elapsedSec: Math.floor(this.campaignElapsed),
        difficulty: this.difficulty,
        commsLine: this.commsLine,
        commsSpeaker: this.commsSpeaker,
        completed: this.campaignCompleted,
        failed: this.campaignFailed,
      };
    }

    const mp =
      this.cfg.playMode === 'multiplayer' && this.mpSnapshot
        ? {
            roomCode: this.mpSnapshot.code,
            mode: this.mpSnapshot.mode,
            redScore: this.mpSnapshot.redScore,
            blueScore: this.mpSnapshot.blueScore,
            scoreLimit: this.mpSnapshot.scoreLimit,
            timeRemainingSec: this.mpSnapshot.timeRemainingSec,
            hillOwner: this.mpSnapshot.hillOwner,
            killFeed: this.mpSnapshot.killFeed,
            leaderboard: [...this.mpSnapshot.players].sort((a, b) =>
              this.mpSnapshot?.mode === 'koth' ? b.score - a.score : b.kills - a.kills
            ),
            winner: this.mpSnapshot.winner,
            connected: this.mpConnected,
            localPlayerId: this.cfg.mpLocalPlayerId ?? null,
          }
        : null;

    const splitScreen =
      this.cfg.playMode === 'splitscreen'
        ? {
            p1Kills: this.splitKills[0],
            p2Kills: this.splitKills[1],
            scoreLimit: 10,
            winner: this.splitWinner,
            killFeed: this.splitKillFeed,
          }
        : null;

    this.cfg.onHudUpdate({
      playMode: this.cfg.playMode,
      pointerLocked: this.pointerLocked,
      paused: this.paused,
      players: playersHud,
      campaign,
      multiplayer: mp,
      splitScreen,
    });
  }

  private renderScene(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (this.cfg.playMode === 'splitscreen' && this.players.length === 2) {
      this.renderer.setScissorTest(true);
      const halfH = Math.floor(h / 2);

      // Top viewport: Player 1
      this.players[0].vmContainer.visible = this.players[0].zoomLevel === 0 && this.players[0].alive;
      if (this.players[0].thirdPerson) this.players[0].thirdPerson.group.visible = false;
      if (this.players[1].thirdPerson) this.players[1].thirdPerson.group.visible = this.players[1].alive;
      this.renderer.setViewport(0, halfH, w, h - halfH);
      this.renderer.setScissor(0, halfH, w, h - halfH);
      this.renderer.render(this.scene, this.players[0].camera);

      // Bottom viewport: Player 2
      this.players[1].vmContainer.visible = this.players[1].zoomLevel === 0 && this.players[1].alive;
      if (this.players[1].thirdPerson) this.players[1].thirdPerson.group.visible = false;
      if (this.players[0].thirdPerson) this.players[0].thirdPerson.group.visible = this.players[0].alive;
      this.renderer.setViewport(0, 0, w, halfH);
      this.renderer.setScissor(0, 0, w, halfH);
      this.renderer.render(this.scene, this.players[1].camera);

      this.renderer.setScissorTest(false);
    } else {
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.render(this.scene, this.players[0].camera);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (!this.paused) {
      this.animTime += dt;
      for (const p of this.players) {
        this.updatePlayer(p, dt);
      }
      if (this.cfg.playMode === 'history') {
        this.updateCampaignAI(dt);
      }
      this.updateEffects(dt);

      // Push local player state to WebSocket server at ~20Hz
      if (this.cfg.playMode === 'multiplayer' && this.cfg.sendWs) {
        this.wsStateTimer += dt;
        if (this.wsStateTimer >= 0.05) {
          this.wsStateTimer = 0;
          const p0 = this.players[0];
          this.cfg.sendWs({
            type: 'player:state',
            x: p0.x,
            y: p0.y,
            z: p0.z,
            yaw: p0.yaw,
            pitch: p0.pitch,
            vx: p0.vx,
            vy: p0.vy,
            vz: p0.vz,
            weapon: this.getActiveWeapon(p0),
            crouching: p0.crouching,
          });
        }
      }
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.075) {
      this.hudTimer = 0;
      this.pushHudSnapshot();
    }

    this.renderScene();
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('mousemove', this.boundMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    window.removeEventListener('wheel', this.boundWheel);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    window.removeEventListener('resize', this.boundResize);
    this.renderer.domElement.removeEventListener('contextmenu', this.boundContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);

    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }

    this.textures.dispose();
    if (this.pmremEnvTex) this.pmremEnvTex.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}

void _tmpRight;
void _tmpUp;
void _lookTarget;
