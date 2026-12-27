import type { GamepadSettings } from '../../shared/types';

export interface GamepadInputState {
  connected: boolean;
  isXbox360Wireless: boolean;
  mappingMode: 'standard' | 'xpad-raw';
  label: string;
  slot: number;
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  fire: boolean;
  grenade: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  crouch: boolean;
  meleePressed: boolean;
  reloadPressed: boolean;
  switchWeaponPressed: boolean;
  zoomPressed: boolean;
  pausePressed: boolean;
  scoreboardHeld: boolean;
  rawButtons: boolean[];
  rawAxes: number[];
}

export interface DetectedControllerSlot {
  slot: number;
  connected: boolean;
  id: string;
  label: string;
  isXbox360Wireless: boolean;
  mappingMode: 'standard' | 'xpad-raw';
  axes: number[];
  buttons: number[];
}

const STORAGE_KEY = 'ringfall_gamepad_settings_v1';

export const DEFAULT_GAMEPAD_SETTINGS: GamepadSettings = {
  deadzone: 0.14,
  sensitivityX: 1.0,
  sensitivityY: 0.85,
  invertY: false,
  layout: 'default',
  vibration: true,
  p1Slot: 0,
  p2Slot: 1,
};

export function loadGamepadSettings(): GamepadSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GAMEPAD_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GamepadSettings>;
    return {
      ...DEFAULT_GAMEPAD_SETTINGS,
      ...parsed,
      deadzone: Math.max(0.05, Math.min(0.4, Number(parsed.deadzone ?? 0.14))),
      sensitivityX: Math.max(0.3, Math.min(2.6, Number(parsed.sensitivityX ?? 1.0))),
      sensitivityY: Math.max(0.3, Math.min(2.6, Number(parsed.sensitivityY ?? 0.85))),
      p1Slot: Math.max(0, Math.min(3, Math.round(Number(parsed.p1Slot ?? 0)))),
      p2Slot: Math.max(0, Math.min(3, Math.round(Number(parsed.p2Slot ?? 1)))),
    };
  } catch {
    return { ...DEFAULT_GAMEPAD_SETTINGS };
  }
}

export function saveGamepadSettings(settings: GamepadSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota issues
  }
}

/**
 * Recognizes the Microsoft Corp. Xbox 360 Wireless Adapter (USB ID 045e:0719)
 * exposed by Linux xpad / Windows XInput / macOS drivers.
 */
export function isXbox360WirelessId(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    (lower.includes('045e') && lower.includes('0719')) ||
    lower.includes('xbox 360 wireless') ||
    lower.includes('x-box 360') ||
    lower.includes('xbox 360') ||
    lower.includes('xinput')
  );
}

export function formatControllerLabel(id: string, slot: number): string {
  if (!id) return `Slot ${slot + 1} · Empty`;
  if (id.toLowerCase().includes('045e') && id.toLowerCase().includes('0719')) {
    return `Xbox 360 Wireless (045e:0719) #${slot + 1}`;
  }
  if (isXbox360WirelessId(id)) {
    return `Xbox 360 Controller #${slot + 1}`;
  }
  return id.replace(/\s*\(.*?\)\s*/g, '').slice(0, 28) || `Gamepad #${slot + 1}`;
}

function applyRadialDeadzone(x: number, y: number, dz: number): [number, number] {
  const mag = Math.hypot(x, y);
  if (mag <= dz) return [0, 0];
  const scaled = Math.min(1, (mag - dz) / (1 - dz));
  // Smooth Halo-style quadratic aim curve for fine tracking + fast turns
  const curved = scaled * (0.45 + 0.55 * scaled);
  return [(x / mag) * curved, (y / mag) * curved];
}

function btnVal(gp: Gamepad, idx: number): number {
  const b = gp.buttons[idx];
  return b ? (typeof b.value === 'number' ? b.value : b.pressed ? 1 : 0) : 0;
}

function btnDown(gp: Gamepad, idx: number): boolean {
  const b = gp.buttons[idx];
  return b ? b.pressed || b.value > 0.5 : false;
}

/** Reads trigger value supporting both W3C standard mapping and Linux xpad raw axes for 045e:0719 */
function readTriggers(gp: Gamepad, isRawXpad: boolean): { lt: number; rt: number } {
  if (!isRawXpad) {
    return { lt: btnVal(gp, 6), rt: btnVal(gp, 7) };
  }
  // Raw Linux xpad kernel driver exposes LT on axis[2] and RT on axis[5] spanning [-1, +1]
  const rawLt = gp.axes.length > 2 ? (gp.axes[2] + 1) * 0.5 : btnVal(gp, 6);
  const rawRt = gp.axes.length > 5 ? (gp.axes[5] + 1) * 0.5 : btnVal(gp, 7);
  return {
    lt: Math.max(0, Math.min(1, rawLt)),
    rt: Math.max(0, Math.min(1, rawRt)),
  };
}

export class GamepadManager {
  private prevJump = new Map<number, boolean>();
  private prevMelee = new Map<number, boolean>();
  private prevReload = new Map<number, boolean>();
  private prevSwitch = new Map<number, boolean>();
  private prevZoom = new Map<number, boolean>();
  private prevPause = new Map<number, boolean>();

  getDetectedSlots(): DetectedControllerSlot[] {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const out: DetectedControllerSlot[] = [];
    for (let slot = 0; slot < 4; slot++) {
      const gp = pads[slot] ?? null;
      if (!gp || !gp.connected) {
        out.push({
          slot,
          connected: false,
          id: '',
          label: `Slot ${slot + 1} · Empty`,
          isXbox360Wireless: false,
          mappingMode: 'standard',
          axes: [],
          buttons: [],
        });
        continue;
      }
      const isRawXpad = gp.mapping !== 'standard' && gp.axes.length >= 6;
      out.push({
        slot,
        connected: true,
        id: gp.id,
        label: formatControllerLabel(gp.id, slot),
        isXbox360Wireless: isXbox360WirelessId(gp.id),
        mappingMode: isRawXpad ? 'xpad-raw' : 'standard',
        axes: gp.axes.map((a) => Number(a.toFixed(2))),
        buttons: gp.buttons.map((b) => (b.pressed ? 1 : Number(b.value.toFixed(2)))),
      });
    }
    return out;
  }

  pollSlot(slot: number, settings: GamepadSettings): GamepadInputState {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads[slot] ?? null;
    if (!gp || !gp.connected) {
      return {
        connected: false,
        isXbox360Wireless: false,
        mappingMode: 'standard',
        label: '',
        slot,
        moveX: 0,
        moveY: 0,
        lookX: 0,
        lookY: 0,
        fire: false,
        grenade: false,
        jumpPressed: false,
        jumpHeld: false,
        crouch: false,
        meleePressed: false,
        reloadPressed: false,
        switchWeaponPressed: false,
        zoomPressed: false,
        pausePressed: false,
        scoreboardHeld: false,
        rawButtons: [],
        rawAxes: [],
      };
    }

    const isRawXpad = gp.mapping !== 'standard' && gp.axes.length >= 6;
    const lsX = gp.axes[0] ?? 0;
    const lsY = gp.axes[1] ?? 0;
    const rsX = isRawXpad ? (gp.axes[3] ?? 0) : (gp.axes[2] ?? 0);
    const rsY = isRawXpad ? (gp.axes[4] ?? 0) : (gp.axes[3] ?? 0);

    const [moveX, moveY] = applyRadialDeadzone(lsX, lsY, settings.deadzone);
    const [rawLookX, rawLookY] = applyRadialDeadzone(rsX, rsY, settings.deadzone * 0.9);
    const lookX = rawLookX * settings.sensitivityX;
    const lookY = rawLookY * settings.sensitivityY * (settings.invertY ? -1 : 1);

    const { lt, rt } = readTriggers(gp, isRawXpad);

    // Xbox 360 standard/xpad button indices:
    // 0: A, 1: B, 2: X, 3: Y, 4: LB, 5: RB, 6: LT/Back(raw), 7: RT/Start(raw), 8: Back, 9: Start, 10: LS, 11: RS
    const idxA = 0;
    const idxB = 1;
    const idxX = 2;
    const idxY = 3;
    const idxLB = 4;
    const idxRB = 5;
    const idxBack = isRawXpad ? 6 : 8;
    const idxStart = isRawXpad ? 7 : 9;
    const idxLS = isRawXpad ? 9 : 10;
    const idxRS = isRawXpad ? 10 : 11;

    const bumperJumper = settings.layout === 'bumper_jumper';
    const jumpHeld = bumperJumper ? btnDown(gp, idxLB) : btnDown(gp, idxA);
    const meleeHeld = bumperJumper ? btnDown(gp, idxRB) : btnDown(gp, idxB) || btnDown(gp, idxRB);
    const reloadHeld = btnDown(gp, idxX) || (bumperJumper ? btnDown(gp, idxA) : btnDown(gp, idxLB));
    const switchHeld = btnDown(gp, idxY);
    const zoomHeld = btnDown(gp, idxRS);
    const crouchHeld = btnDown(gp, idxLS);
    const pauseHeld = btnDown(gp, idxStart);
    const scoreboardHeld = btnDown(gp, idxBack);

    const jumpPressed = jumpHeld && !(this.prevJump.get(slot) ?? false);
    const meleePressed = meleeHeld && !(this.prevMelee.get(slot) ?? false);
    const reloadPressed = reloadHeld && !(this.prevReload.get(slot) ?? false);
    const switchWeaponPressed = switchHeld && !(this.prevSwitch.get(slot) ?? false);
    const zoomPressed = zoomHeld && !(this.prevZoom.get(slot) ?? false);
    const pausePressed = pauseHeld && !(this.prevPause.get(slot) ?? false);

    this.prevJump.set(slot, jumpHeld);
    this.prevMelee.set(slot, meleeHeld);
    this.prevReload.set(slot, reloadHeld);
    this.prevSwitch.set(slot, switchHeld);
    this.prevZoom.set(slot, zoomHeld);
    this.prevPause.set(slot, pauseHeld);

    return {
      connected: true,
      isXbox360Wireless: isXbox360WirelessId(gp.id),
      mappingMode: isRawXpad ? 'xpad-raw' : 'standard',
      label: formatControllerLabel(gp.id, slot),
      slot,
      moveX,
      moveY,
      lookX,
      lookY,
      fire: rt > 0.35,
      grenade: lt > 0.45,
      jumpPressed,
      jumpHeld,
      crouch: crouchHeld,
      meleePressed,
      reloadPressed,
      switchWeaponPressed,
      zoomPressed,
      pausePressed,
      scoreboardHeld,
      rawButtons: gp.buttons.map((b) => b.pressed),
      rawAxes: Array.from(gp.axes),
    };
  }

  rumble(slot: number, weak: number, strong: number, durationMs: number, enabled = true): void {
    if (!enabled) return;
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads[slot] as (Gamepad & {
      vibrationActuator?: { playEffect?: (type: string, opts: Record<string, number>) => Promise<void> };
    }) | null;
    if (!gp?.vibrationActuator?.playEffect) return;
    gp.vibrationActuator
      .playEffect('dual-rumble', {
        startDelay: 0,
        duration: durationMs,
        weakMagnitude: Math.max(0, Math.min(1, weak)),
        strongMagnitude: Math.max(0, Math.min(1, strong)),
      })
      .catch(() => {
        // Ignore unsupported haptic errors
      });
  }
}
