import { Crosshair, Gamepad2, Shield, Target } from 'lucide-react';
import type { HudSnapshot, PlayerHudState, WeaponId } from '../../shared/types';
import { WEAPONS } from '../../shared/weapons';

interface HudOverlayProps {
  hud: HudSnapshot;
  onResume: () => void;
  onExit: () => void;
  onOpenControllers: () => void;
  onRematch?: () => void;
  onNextChapter?: (nextId: number) => void;
}

function WeaponReticle({
  weapon,
  spread,
  locked,
  zoomLevel,
  hitmarker,
}: {
  weapon: WeaponId;
  spread: number;
  locked: boolean;
  zoomLevel: number;
  hitmarker: PlayerHudState['hitmarker'];
}) {
  const color = locked ? '#ef4444' : '#a5f3fc';
  const expand = Math.min(18, spread * 380);

  if (zoomLevel > 0 && weapon === 'rail') {
    return (
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 28%, rgba(4, 12, 24, 0.88) 52%, rgba(2, 6, 12, 0.96) 100%)',
          }}
        />
        <svg viewBox="0 0 240 240" className="w-[340px] h-[340px] relative">
          <circle cx="120" cy="120" r="96" fill="none" stroke={color} strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="12" y1="120" x2="96" y2="120" stroke={color} strokeOpacity="0.7" strokeWidth="1.2" />
          <line x1="144" y1="120" x2="228" y2="120" stroke={color} strokeOpacity="0.7" strokeWidth="1.2" />
          <line x1="120" y1="12" x2="120" y2="96" stroke={color} strokeOpacity="0.7" strokeWidth="1.2" />
          <line x1="120" y1="144" x2="120" y2="228" stroke={color} strokeOpacity="0.7" strokeWidth="1.2" />
          <circle cx="120" cy="120" r="2.2" fill={locked ? '#ef4444' : '#e0f2fe'} />
        </svg>
        <span className="absolute bottom-[24%] font-mono-num text-xs tracking-wider text-sky-200/80">
          {zoomLevel === 2 ? '4.0×' : '2.0×'}
        </span>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
      <svg viewBox="0 0 120 120" className="w-24 h-24">
        {weapon === 'br' && (
          <g stroke={color} fill="none" strokeWidth="1.6" strokeOpacity="0.88">
            <circle cx="60" cy="60" r={12 + expand * 0.45} strokeDasharray="10 9" />
            <line x1={38 - expand * 0.5} y1="60" x2="45" y2="60" />
            <line x1="75" y1="60" x2={82 + expand * 0.5} y2="60" />
            <circle cx="60" cy="60" r="1.7" fill={color} stroke="none" />
          </g>
        )}
        {weapon === 'magnum' && (
          <g stroke={color} fill="none" strokeWidth="1.7" strokeOpacity="0.9">
            <line x1="60" y1={42 - expand * 0.4} x2="60" y2="52" />
            <line x1="60" y1="68" x2="60" y2={78 + expand * 0.4} />
            <line x1={42 - expand * 0.4} y1="60" x2="52" y2="60" />
            <line x1="68" y1="60" x2={78 + expand * 0.4} y2="60" />
            <circle cx="60" cy="60" r="1.5" fill={color} stroke="none" />
          </g>
        )}
        {weapon === 'plasma' && (
          <g stroke={color} fill="none" strokeWidth="1.8" strokeOpacity="0.9">
            <path d={`M ${42 - expand * 0.4} 50 A 20 20 0 0 0 ${42 - expand * 0.4} 70`} />
            <path d={`M ${78 + expand * 0.4} 50 A 20 20 0 0 1 ${78 + expand * 0.4} 70`} />
            <circle cx="60" cy="60" r="2.2" fill={color} stroke="none" />
          </g>
        )}
        {weapon === 'rail' && (
          <g stroke={color} fill="none" strokeWidth="1.4" strokeOpacity="0.88">
            <circle cx="60" cy="60" r="10" />
            <line x1="40" y1="60" x2="52" y2="60" />
            <line x1="68" y1="60" x2="80" y2="60" />
            <circle cx="60" cy="60" r="1.5" fill={color} stroke="none" />
          </g>
        )}
        {weapon === 'sword' && (
          <g stroke={locked ? '#ef4444' : '#7dd3fc'} fill="none" strokeWidth="2.4" strokeOpacity="0.92">
            <path d="M 38 72 Q 60 32 82 72" />
            <circle cx="60" cy="60" r="2.4" fill={locked ? '#ef4444' : '#e0f2fe'} stroke="none" />
          </g>
        )}

        {hitmarker !== 'none' && (
          <g
            stroke={hitmarker === 'kill' ? '#ef4444' : hitmarker === 'headshot' ? '#fbbf24' : '#f8fafc'}
            strokeWidth={hitmarker === 'kill' ? '2.6' : '2.0'}
            strokeLinecap="round"
          >
            <line x1="48" y1="48" x2="54" y2="54" />
            <line x1="72" y1="48" x2="66" y2="54" />
            <line x1="48" y1="72" x2="54" y2="66" />
            <line x1="72" y1="72" x2="66" y2="66" />
          </g>
        )}
      </svg>
      {zoomLevel > 0 && weapon !== 'rail' && (
        <span className="absolute mt-28 font-mono-num text-[11px] text-sky-200/80">2.0×</span>
      )}
    </div>
  );
}

function MotionRadar({ blips }: { blips: PlayerHudState['radarBlips'] }) {
  return (
    <div
      className="relative w-28 h-28 rounded-full border border-sky-300/35 overflow-hidden"
      style={{ backgroundColor: 'rgba(6, 16, 30, 0.72)' }}
    >
      <svg viewBox="-50 -50 100 100" className="w-full h-full">
        <circle cx="0" cy="0" r="46" fill="none" stroke="rgba(125,211,252,0.18)" strokeWidth="0.8" />
        <circle cx="0" cy="0" r="28" fill="none" stroke="rgba(125,211,252,0.2)" strokeWidth="0.8" />
        <circle cx="0" cy="0" r="12" fill="none" stroke="rgba(125,211,252,0.16)" strokeWidth="0.8" />
        <line x1="0" y1="0" x2="-32" y2="-32" stroke="rgba(125,211,252,0.18)" strokeWidth="0.8" />
        <line x1="0" y1="0" x2="32" y2="-32" stroke="rgba(125,211,252,0.18)" strokeWidth="0.8" />
        <circle cx="0" cy="0" r="2.6" fill="#e0f2fe" />
        {blips.map((b, i) => {
          const x = Math.max(-42, Math.min(42, b.dx * 42));
          const y = Math.max(-42, Math.min(42, b.dz * 42));
          const fill =
            b.kind === 'enemy' ? '#ef4444' : b.kind === 'objective' ? '#f59e0b' : '#38bdf8';
          return <circle key={i} cx={x} cy={y} r={b.kind === 'objective' ? 3.8 : 3.1} fill={fill} />;
        })}
      </svg>
    </div>
  );
}

function PlayerViewportHud({
  p,
  compact,
  label,
}: {
  p: PlayerHudState;
  compact: boolean;
  label?: string;
}) {
  const wDef = WEAPONS[p.weapon];
  const shieldPct = Math.max(0, Math.min(100, (p.shield / p.maxShield) * 100));
  const healthPct = Math.max(0, Math.min(100, (p.health / p.maxHealth) * 100));

  return (
    <div className="relative w-full h-full overflow-hidden pointer-events-none">
      {/* Subtle low-shield / damage edge vignette */}
      {p.shieldBroken && p.alive && (
        <div
          className="absolute inset-0"
          style={{
            boxShadow: 'inset 0 0 90px rgba(239, 68, 68, 0.42)',
          }}
        />
      )}
      {p.damageFlashSeq > 0 && (
        <div
          key={p.damageFlashSeq}
          className="absolute inset-0 animate-hit-flash"
          style={{
            boxShadow: 'inset 0 0 70px rgba(239, 68, 68, 0.55)',
          }}
        />
      )}

      {/* Reticle */}
      {p.alive && (
        <WeaponReticle
          weapon={p.weapon}
          spread={p.spreadFactor}
          locked={p.aimAssistLocked}
          zoomLevel={p.zoomLevel}
          hitmarker={p.hitmarker}
        />
      )}

      {/* Medal Toast */}
      {p.medal && (
        <div
          key={p.medalSeq}
          className="absolute top-[22%] left-1/2 -translate-x-1/2 px-4 py-1.5 rounded bg-[#071324]/85 border border-amber-400/40 animate-panel-in"
        >
          <span className="font-display text-sm font-semibold tracking-wide text-amber-300">
            {p.medal}
          </span>
        </div>
      )}

      {/* Pickup Notification */}
      {p.interactPrompt && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-[#071324]/80 text-xs text-sky-100">
          {p.interactPrompt}
        </div>
      )}

      {/* Respawn overlay */}
      {!p.alive && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/45">
          <div className="text-center">
            <div className="font-display text-2xl font-semibold text-slate-100">Eliminated</div>
            {p.respawnSec > 0 && (
              <div className="font-mono-num text-sm text-sky-300 mt-1">
                Respawning in {p.respawnSec}s
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top-Right Shield + Vitality + Weapon */}
      <div className={`absolute ${compact ? 'top-3 right-4' : 'top-5 right-6'} flex flex-col items-end gap-2`}>
        {label && (
          <div className="font-display text-xs font-semibold tracking-wide text-slate-200/90">
            {label}
          </div>
        )}
        <div
          className={`${compact ? 'w-44' : 'w-60'} p-2.5 rounded-md border border-sky-300/25`}
          style={{ backgroundColor: 'rgba(6, 16, 30, 0.72)' }}
        >
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="flex items-center gap-1.5 text-sky-200/85">
              <Shield className="w-3.5 h-3.5" />
              {p.shieldBroken ? 'Shield Down' : p.shieldRecharging ? 'Recharging' : 'Shield'}
            </span>
            <span className="font-mono-num text-slate-100">{p.shield}</span>
          </div>
          <div className="h-2.5 w-full bg-slate-900/90 rounded-sm overflow-hidden">
            <div
              className="h-full transition-all duration-100"
              style={{
                width: `${shieldPct}%`,
                backgroundColor: p.shield < 25 ? '#ef4444' : p.shield < 55 ? '#f59e0b' : '#38bdf8',
              }}
            />
          </div>
          <div className="h-1.5 w-full bg-slate-900/90 rounded-sm overflow-hidden mt-1.5">
            <div
              className="h-full transition-all duration-100"
              style={{
                width: `${healthPct}%`,
                backgroundColor: healthPct < 35 ? '#ef4444' : '#e2e8f0',
              }}
            />
          </div>
        </div>

        <div
          className={`${compact ? 'w-44' : 'w-60'} px-3 py-2 rounded-md border border-slate-500/30 flex items-center justify-between`}
          style={{ backgroundColor: 'rgba(6, 16, 30, 0.72)' }}
        >
          <div>
            <div className="font-display text-xs font-semibold text-slate-100">{wDef.name}</div>
            <div className="text-[11px] text-slate-400">
              {wDef.isMelee ? 'Melee energy' : p.reloading ? 'Reloading...' : p.overheated ? 'Overheated' : `Grenades: ${p.grenades}`}
            </div>
          </div>
          <div className="font-mono-num text-right">
            {wDef.isHeatBased ? (
              <span className={`text-lg font-semibold ${p.overheated ? 'text-red-400' : 'text-sky-300'}`}>
                {p.heat}%
              </span>
            ) : wDef.isMelee ? (
              <span className="text-sm font-semibold text-sky-300">Ready</span>
            ) : (
              <div>
                <span className="text-xl font-semibold text-slate-100">{p.mag}</span>
                <span className="text-xs text-slate-400 ml-1">/ {p.reserve}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom-Left Motion Tracker */}
      {!compact && (
        <div className="absolute bottom-5 left-6 flex items-end gap-3">
          <MotionRadar blips={p.radarBlips} />
          {p.usingController && (
            <div
              className="px-2.5 py-1 rounded border border-sky-400/25 flex items-center gap-1.5 text-[11px] text-sky-200/90"
              style={{ backgroundColor: 'rgba(6, 16, 30, 0.72)' }}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>{p.controllerLabel}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function HudOverlay({
  hud,
  onResume,
  onExit,
  onOpenControllers,
  onRematch,
  onNextChapter,
}: HudOverlayProps) {
  const p0 = hud.players[0];
  const p1 = hud.players[1];

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* Split-screen dual viewports */}
      {hud.playMode === 'splitscreen' && p0 && p1 ? (
        <div className="w-full h-full flex flex-col">
          <div className="relative flex-1 border-b border-sky-400/35">
            <PlayerViewportHud p={p0} compact label={`Player 1 · ${hud.splitScreen?.p1Kills ?? 0} Kills`} />
          </div>
          <div className="relative flex-1">
            <PlayerViewportHud p={p1} compact label={`Player 2 · ${hud.splitScreen?.p2Kills ?? 0} Kills`} />
          </div>
        </div>
      ) : (
        p0 && <PlayerViewportHud p={p0} compact={false} />
      )}

      {/* Top-Left Campaign / Multiplayer Match Info */}
      {hud.campaign && (
        <div
          className="absolute top-5 left-6 max-w-sm px-4 py-3 rounded-md border border-amber-400/30"
          style={{ backgroundColor: 'rgba(6, 16, 30, 0.74)' }}
        >
          <div className="flex items-center gap-2 text-xs text-amber-300/90 font-medium">
            <Target className="w-3.5 h-3.5" />
            <span>{hud.campaign.chapterTitle}</span>
            <span aria-hidden="true">·</span>
            <span>Wave {hud.campaign.waveIndex}/{hud.campaign.totalWaves}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{formatTime(hud.campaign.elapsedSec)}</span>
          </div>
          <div className="text-sm font-medium text-slate-100 mt-1">
            {hud.campaign.objectiveText}
          </div>
          <div className="text-xs text-slate-300/85 mt-1 font-mono-num">
            Beacons {hud.campaign.objectiveProgress}/{hud.campaign.objectiveTotal} · Hostiles {hud.campaign.enemiesRemaining} · Score {p0?.score ?? 0}
          </div>
        </div>
      )}

      {hud.campaign?.commsLine && (
        <div
          className="absolute top-28 left-6 max-w-md px-4 py-2.5 rounded-md border border-sky-400/25 animate-panel-in"
          style={{ backgroundColor: 'rgba(6, 16, 30, 0.8)' }}
        >
          <div className="text-[11px] font-semibold text-sky-300">{hud.campaign.commsSpeaker}</div>
          <div className="text-xs text-slate-100 mt-0.5 leading-relaxed">{hud.campaign.commsLine}</div>
        </div>
      )}

      {hud.multiplayer && (
        <div
          className="absolute top-5 left-6 px-4 py-2.5 rounded-md border border-sky-300/25"
          style={{ backgroundColor: 'rgba(6, 16, 30, 0.76)' }}
        >
          <div className="flex items-center gap-3 text-xs text-slate-300">
            <span className="font-display font-semibold text-slate-100">
              Room {hud.multiplayer.roomCode}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{formatTime(hud.multiplayer.timeRemainingSec)}</span>
            <span aria-hidden="true">·</span>
            <span>{hud.multiplayer.leaderboard.length} Players</span>
          </div>
          {hud.multiplayer.mode === 'team_slayer' ? (
            <div className="flex items-center gap-4 mt-1 font-mono-num text-sm font-semibold">
              <span className="text-red-400">Red {hud.multiplayer.redScore}</span>
              <span className="text-slate-500">/</span>
              <span className="text-sky-400">Blue {hud.multiplayer.blueScore}</span>
              <span className="text-xs text-slate-400 font-normal">Target {hud.multiplayer.scoreLimit}</span>
            </div>
          ) : (
            <div className="flex items-center gap-3 mt-1 font-mono-num text-xs text-amber-300">
              <span>
                {hud.multiplayer.mode === 'koth'
                  ? `Hill: ${hud.multiplayer.hillOwner ?? 'Unclaimed'}`
                  : `Kills ${p0?.kills ?? 0} / ${hud.multiplayer.scoreLimit}`}
              </span>
              <span className="text-slate-400">Deaths {p0?.deaths ?? 0}</span>
            </div>
          )}
        </div>
      )}

      {/* Kill Feed (Multiplayer / Splitscreen) */}
      {(hud.multiplayer?.killFeed?.length || hud.splitScreen?.killFeed?.length) ? (
        <div className="absolute bottom-6 right-6 flex flex-col items-end gap-1">
          {(hud.multiplayer?.killFeed ?? hud.splitScreen?.killFeed ?? []).slice(-4).map((kf) => (
            <div
              key={kf.id}
              className="px-2.5 py-1 rounded text-xs font-medium text-slate-100"
              style={{ backgroundColor: 'rgba(6, 16, 30, 0.72)' }}
            >
              <span className="text-sky-300">{kf.killer}</span>
              <span className="text-slate-400 mx-1.5">
                {kf.headshot ? 'headshot' : kf.weapon === 'grenade' ? 'blasted' : 'eliminated'}
              </span>
              <span className="text-amber-300">{kf.victim}</span>
            </div>
          ))}
        </div>
      ) : null}

      {/* Minimal keybind hint while actively playing */}
      {!hud.paused && hud.playMode !== 'splitscreen' && !p0?.usingController && hud.pointerLocked && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 text-[11px] text-slate-200/65">
          WASD Move · Mouse Aim · LMB Fire · RMB Scope · G Grenade · F Melee · Q Switch · R Reload · Esc Pause
        </div>
      )}

      {/* Pointer-lock click-to-resume prompt (when not using controller and not paused) */}
      {!hud.paused && hud.playMode !== 'splitscreen' && !hud.pointerLocked && !p0?.usingController && !hud.campaign?.completed && !hud.campaign?.failed && !hud.multiplayer?.winner && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-auto bg-black/35">
          <div
            className="px-7 py-6 rounded-lg border border-sky-300/30 text-center max-w-sm"
            style={{ backgroundColor: 'rgba(9, 15, 26, 0.92)' }}
          >
            <Crosshair className="w-7 h-7 text-sky-300 mx-auto mb-3" />
            <div className="font-display text-lg font-semibold text-slate-100">Click to Lock Aim</div>
            <p className="text-xs text-slate-300/85 mt-1.5 leading-relaxed">
              Use Mouse + WASD, or press any button on your Xbox 360 Wireless Controller (045e:0719) to play hands-free.
            </p>
            <div className="flex items-center justify-center gap-3 mt-5">
              <button
                onClick={onResume}
                className="px-5 py-2 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Play
              </button>
              <button
                onClick={onOpenControllers}
                className="px-4 py-2 rounded-md border border-slate-500/50 hover:border-sky-300/60 text-slate-200 text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Controller
              </button>
              <button
                onClick={onExit}
                className="px-4 py-2 rounded-md border border-slate-600/50 hover:border-slate-400 text-slate-300 text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu */}
      {hud.paused && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-auto bg-black/60">
          <div
            className="w-full max-w-md p-6 rounded-lg border border-slate-600/50"
            style={{ backgroundColor: 'rgba(11, 18, 30, 0.95)' }}
          >
            <h2 className="font-display text-2xl font-semibold text-slate-100">Paused</h2>
            {hud.multiplayer && (
              <div className="mt-4 border-t border-slate-700/60 pt-3">
                <div className="text-xs text-slate-400 mb-2">Scoreboard · Room {hud.multiplayer.roomCode}</div>
                <div className="space-y-1 max-h-44 overflow-y-auto">
                  {hud.multiplayer.leaderboard.map((pl) => (
                    <div
                      key={pl.id}
                      className="flex items-center justify-between text-xs py-1 px-2 rounded bg-slate-800/50"
                    >
                      <span className={pl.id === hud.multiplayer?.localPlayerId ? 'text-sky-300 font-semibold' : 'text-slate-200'}>
                        {pl.name}
                      </span>
                      <span className="font-mono-num text-slate-300">
                        {pl.kills} K · {pl.deaths} D · {pl.score} pts
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 mt-6">
              <button
                onClick={onResume}
                className="flex-1 px-5 py-2.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Resume
              </button>
              <button
                onClick={onOpenControllers}
                className="px-4 py-2.5 rounded-md border border-slate-600 hover:border-sky-300/60 text-slate-200 text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Controller Setup
              </button>
              <button
                onClick={onExit}
                className="px-4 py-2.5 rounded-md border border-slate-600 hover:border-red-400/70 text-slate-200 text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Exit Match
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Campaign Complete / Failed Overlay */}
      {hud.campaign && (hud.campaign.completed || hud.campaign.failed) && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-auto bg-black/65">
          <div
            className="w-full max-w-md p-7 rounded-lg border border-amber-400/40 text-center"
            style={{ backgroundColor: 'rgba(11, 18, 30, 0.96)' }}
          >
            <div className="text-xs font-medium text-amber-300 mb-1">
              {hud.campaign.chapterTitle} · {hud.campaign.difficulty}
            </div>
            <h2 className="font-display text-3xl font-semibold text-slate-100">
              {hud.campaign.completed ? 'Chapter Complete' : 'Mission Failed'}
            </h2>
            <div className="flex items-center justify-center gap-6 mt-5 font-mono-num text-sm">
              <div>
                <div className="text-slate-400 text-xs">Time</div>
                <div className="text-slate-100 font-semibold mt-0.5">{formatTime(hud.campaign.elapsedSec)}</div>
              </div>
              <div>
                <div className="text-slate-400 text-xs">Kills</div>
                <div className="text-slate-100 font-semibold mt-0.5">{p0?.kills ?? 0}</div>
              </div>
              <div>
                <div className="text-slate-400 text-xs">Score</div>
                <div className="text-amber-300 font-semibold mt-0.5">{p0?.score ?? 0}</div>
              </div>
            </div>
            <div className="flex items-center justify-center gap-3 mt-7">
              {hud.campaign.completed && hud.campaign.chapterId < 3 && onNextChapter && (
                <button
                  onClick={() => onNextChapter(hud.campaign!.chapterId + 1)}
                  className="px-5 py-2.5 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  Next Chapter
                </button>
              )}
              <button
                onClick={onExit}
                className="px-5 py-2.5 rounded-md border border-slate-500 hover:border-slate-300 text-slate-100 text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Return to History
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multiplayer / Splitscreen Match End */}
      {(hud.multiplayer?.winner || hud.splitScreen?.winner) && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-auto bg-black/65">
          <div
            className="w-full max-w-md p-7 rounded-lg border border-sky-400/40 text-center"
            style={{ backgroundColor: 'rgba(11, 18, 30, 0.96)' }}
          >
            <div className="text-xs text-sky-300 mb-1">Match Over</div>
            <h2 className="font-display text-3xl font-semibold text-slate-100">
              {hud.multiplayer?.winner ?? hud.splitScreen?.winner} Wins
            </h2>
            <div className="flex items-center justify-center gap-3 mt-7">
              {onRematch && (
                <button
                  onClick={onRematch}
                  className="px-5 py-2.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  Rematch
                </button>
              )}
              <button
                onClick={onExit}
                className="px-5 py-2.5 rounded-md border border-slate-500 hover:border-slate-300 text-slate-100 text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Leave Match
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
