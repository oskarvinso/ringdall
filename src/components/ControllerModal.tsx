import { useEffect, useState } from 'react';
import { Gamepad2, Vibrate, X } from 'lucide-react';
import type { GamepadSettings } from '../../shared/types';
import { GamepadManager, type DetectedControllerSlot } from '../game/gamepad';

interface ControllerModalProps {
  settings: GamepadSettings;
  onChange: (next: GamepadSettings) => void;
  onClose: () => void;
}

const gm = new GamepadManager();

export function ControllerModal({ settings, onChange, onClose }: ControllerModalProps) {
  const [slots, setSlots] = useState<DetectedControllerSlot[]>(() => gm.getDetectedSlots());

  useEffect(() => {
    const id = window.setInterval(() => {
      setSlots(gm.getDetectedSlots());
    }, 90);
    return () => window.clearInterval(id);
  }, []);

  const activeCount = slots.filter((s) => s.connected).length;
  const p1State = gm.pollSlot(settings.p1Slot, settings);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg border border-slate-700 p-6 animate-panel-in"
        style={{ backgroundColor: '#0e1624' }}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-100 flex items-center gap-2.5">
              <Gamepad2 className="w-5 h-5 text-sky-400" />
              Xbox 360 Wireless Adapter (045e:0719)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Supports up to 4 paired wireless controllers via W3C Gamepad API and Linux raw xpad mapping.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close controller settings"
            className="p-2 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Wireless Receiver Slots */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
          {slots.map((s) => (
            <div
              key={s.slot}
              className={`p-3.5 rounded-md border ${
                s.connected ? 'border-sky-500/50 bg-slate-900/80' : 'border-slate-800 bg-slate-900/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100">
                  Slot {s.slot + 1}
                </span>
                <span className={`text-[11px] font-mono-num ${s.connected ? 'text-sky-300' : 'text-slate-500'}`}>
                  {s.connected ? (s.isXbox360Wireless ? '045e:0719 / XInput' : 'Standard') : 'Empty'}
                </span>
              </div>
              <div className="text-xs text-slate-300 mt-1 truncate">
                {s.connected ? s.label : 'Press the Guide button to pair'}
              </div>
              {s.connected && (
                <div className="flex items-center gap-2 mt-2.5">
                  <button
                    onClick={() => onChange({ ...settings, p1Slot: s.slot })}
                    className={`px-2.5 py-1 text-[11px] rounded cursor-pointer ${
                      settings.p1Slot === s.slot
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    Assign P1
                  </button>
                  <button
                    onClick={() => onChange({ ...settings, p2Slot: s.slot })}
                    className={`px-2.5 py-1 text-[11px] rounded cursor-pointer ${
                      settings.p2Slot === s.slot
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    Assign P2
                  </button>
                  <button
                    onClick={() => gm.rumble(s.slot, 0.5, 0.9, 240, true)}
                    className="ml-auto px-2 py-1 text-[11px] rounded bg-slate-800 text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <Vibrate className="w-3 h-3" />
                    Test
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Live Stick Telemetry (if P1 connected) */}
        {p1State.connected && (
          <div className="mt-5 p-4 rounded-md bg-slate-900/70 border border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <div className="text-slate-400">Move X / Y</div>
              <div className="font-mono-num text-sky-300 mt-0.5">
                {p1State.moveX.toFixed(2)} / {p1State.moveY.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Look X / Y</div>
              <div className="font-mono-num text-sky-300 mt-0.5">
                {p1State.lookX.toFixed(2)} / {p1State.lookY.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Mapping</div>
              <div className="font-mono-num text-slate-200 mt-0.5">
                {p1State.mappingMode === 'xpad-raw' ? 'Linux xpad raw' : 'W3C standard'}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Triggers</div>
              <div className="font-mono-num text-slate-200 mt-0.5">
                {p1State.grenade ? 'LT ' : ''}
                {p1State.fire ? 'RT' : ''}
                {!p1State.grenade && !p1State.fire ? 'Idle' : ''}
              </div>
            </div>
          </div>
        )}

        {/* Settings */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mt-5 pt-5 border-t border-slate-800">
          <div className="space-y-4">
            <label className="block">
              <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                <span>Horizontal Look Sensitivity</span>
                <span className="font-mono-num">{settings.sensitivityX.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.4"
                max="2.4"
                step="0.05"
                value={settings.sensitivityX}
                onChange={(e) => onChange({ ...settings, sensitivityX: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                <span>Vertical Look Sensitivity</span>
                <span className="font-mono-num">{settings.sensitivityY.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.4"
                max="2.4"
                step="0.05"
                value={settings.sensitivityY}
                onChange={(e) => onChange({ ...settings, sensitivityY: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                <span>Stick Deadzone</span>
                <span className="font-mono-num">{Math.round(settings.deadzone * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.06"
                max="0.32"
                step="0.01"
                value={settings.deadzone}
                onChange={(e) => onChange({ ...settings, deadzone: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </label>
          </div>

          <div className="space-y-4">
            <div>
              <div className="text-xs text-slate-300 mb-2">Button Layout</div>
              <div className="flex gap-1 p-1 bg-slate-900 rounded-md border border-slate-800">
                <button
                  onClick={() => onChange({ ...settings, layout: 'default' })}
                  className={`flex-1 px-3 py-1.5 text-xs rounded cursor-pointer transition-colors ${
                    settings.layout === 'default'
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Default
                </button>
                <button
                  onClick={() => onChange({ ...settings, layout: 'bumper_jumper' })}
                  className={`flex-1 px-3 py-1.5 text-xs rounded cursor-pointer transition-colors ${
                    settings.layout === 'bumper_jumper'
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Bumper Jumper
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>Invert Y Axis</span>
              <input
                type="checkbox"
                checked={settings.invertY}
                onChange={(e) => onChange({ ...settings, invertY: e.target.checked })}
                className="w-4 h-4 accent-sky-400"
              />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>Dual-Rumble Vibration</span>
              <input
                type="checkbox"
                checked={settings.vibration}
                onChange={(e) => onChange({ ...settings, vibration: e.target.checked })}
                className="w-4 h-4 accent-sky-400"
              />
            </div>
            <div className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-slate-800">
              {settings.layout === 'default'
                ? 'RT Fire · LT Grenade · A Jump · B/RB Melee · X/LB Reload · Y Switch · RS Zoom · LS Crouch · Start Pause'
                : 'RT Fire · LT Grenade · LB Jump · RB Melee · X/A Reload · Y Switch · RS Zoom · LS Crouch · Start Pause'}
            </div>
          </div>
        </div>

        {/* Linux USB hint */}
        {activeCount === 0 && (
          <div className="mt-5 p-3.5 rounded-md bg-slate-900/75 border border-slate-800 text-xs text-slate-300 leading-relaxed">
            No controller detected yet. Press any button on a paired Xbox 360 controller to wake the browser Gamepad API.
            On Linux with <span className="font-mono-num text-sky-300">ID 045e:0719</span>, verify the{' '}
            <span className="font-mono-num text-slate-100">xpad</span> driver is active (<span className="font-mono-num text-slate-400">lsmod | grep xpad</span>).
          </div>
        )}

        <div className="flex justify-end mt-6">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
