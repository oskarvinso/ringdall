import { useCallback, useEffect, useRef, useState } from 'react';
import { Gamepad2, RefreshCw, Users, Volume2, VolumeX } from 'lucide-react';
import { MAP_LIST } from '../shared/maps';
import type {
  AppScreen,
  CampaignRecord,
  ClientWsMessage,
  Difficulty,
  GameMode,
  GamepadSettings,
  HudSnapshot,
  MapId,
  PlayMode,
  RoomSnapshot,
  RoomSummary,
  ServerWsMessage,
} from '../shared/types';
import { CAMPAIGN_CHAPTERS, DIFFICULTY_SCALING, loadCampaignRecords } from './game/campaign';
import { GameEngine } from './game/engine';
import { loadGamepadSettings, saveGamepadSettings } from './game/gamepad';
import { audioEngine } from './game/audio';
import { HudOverlay } from './components/HudOverlay';
import { ControllerModal } from './components/ControllerModal';

const HERO_IMG = '/src/assets/images/menu_ringfall_hero_1798380113241.jpg';

const MODE_LABELS: Record<GameMode, string> = {
  slayer: 'Slayer',
  team_slayer: 'Team Slayer',
  koth: 'King of the Hill',
};

function formatTime(sec: number | null): string {
  if (sec === null) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('menu');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [records, setRecords] = useState<Record<number, CampaignRecord>>(() => loadCampaignRecords());
  const [showControllers, setShowControllers] = useState(false);
  const [muted, setMuted] = useState(false);
  const [gpSettings, setGpSettings] = useState<GamepadSettings>(() => loadGamepadSettings());
  const gpSettingsRef = useRef<GamepadSettings>(gpSettings);
  gpSettingsRef.current = gpSettings;

  // Multiplayer lobby state
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('ringfall_callsign') || `Spartan ${Math.floor(100 + Math.random() * 899)}`;
    } catch {
      return 'Spartan 117';
    }
  });
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [createMap, setCreateMap] = useState<MapId>('monolith');
  const [createMode, setCreateMode] = useState<GameMode>('slayer');
  const [createName, setCreateName] = useState('Ring Arena');
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [splitMap, setSplitMap] = useState<MapId>('station04');

  // Engine & WebSocket refs
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const mpPlayerIdRef = useRef<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const pendingLaunchRef = useRef<{
    playMode: PlayMode;
    mapId: MapId;
    chapterId?: number;
    mpSnapshot?: RoomSnapshot | null;
  } | null>(null);

  const sendWs = useCallback((msg: ClientWsMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const disposeEngine = useCallback(() => {
    if (engineRef.current) {
      engineRef.current.dispose();
      engineRef.current = null;
    }
    setHud(null);
  }, []);

  const launchEngine = useCallback(
    (opts: { playMode: PlayMode; mapId: MapId; chapterId?: number; mpSnapshot?: RoomSnapshot | null }) => {
      disposeEngine();
      pendingLaunchRef.current = opts;
      setScreen('playing');
    },
    [disposeEngine]
  );

  // Mount WebGL engine once screen === 'playing' and canvasMountRef exists
  useEffect(() => {
    if (screen !== 'playing' || !pendingLaunchRef.current || !canvasMountRef.current) return;
    const opts = pendingLaunchRef.current;
    pendingLaunchRef.current = null;
    audioEngine.unlock();

    const engine = new GameEngine(canvasMountRef.current, {
      playMode: opts.playMode,
      mapId: opts.mapId,
      chapterId: opts.chapterId,
      difficulty,
      mpLocalPlayerId: mpPlayerIdRef.current,
      mpInitialSnapshot: opts.mpSnapshot ?? null,
      sendWs,
      getGamepadSettings: () => gpSettingsRef.current,
      onHudUpdate: (snap) => setHud(snap),
      onCampaignFinish: () => {
        setRecords(loadCampaignRecords());
      },
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [screen, difficulty, sendWs]);

  // Connect WebSocket when entering Multiplayer lobby or playing online
  useEffect(() => {
    if (screen !== 'multiplayer' && screen !== 'playing') return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      if (screen === 'multiplayer') sendWs({ type: 'lobby:list' });
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      setLobbyError(null);
      ws.send(JSON.stringify({ type: 'lobby:list' }));
    };

    ws.onmessage = (event) => {
      let msg: ServerWsMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerWsMessage;
      } catch {
        return;
      }
      if (msg.type === 'connected') {
        mpPlayerIdRef.current = msg.playerId;
      } else if (msg.type === 'lobby:rooms') {
        setRooms(msg.rooms);
      } else if (msg.type === 'room:joined') {
        mpPlayerIdRef.current = msg.playerId;
        setLobbyError(null);
        launchEngine({
          playMode: 'multiplayer',
          mapId: msg.snapshot.mapId,
          mpSnapshot: msg.snapshot,
        });
      } else if (msg.type === 'error') {
        setLobbyError(msg.message);
      } else if (engineRef.current) {
        engineRef.current.handleWsEvent(msg);
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
    };
  }, [screen, launchEngine, sendWs]);

  // Cleanup WebSocket on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const handleSaveGp = (next: GamepadSettings) => {
    setGpSettings(next);
    saveGamepadSettings(next);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioEngine.setMuted(next);
  };

  const persistCallsign = (val: string) => {
    setPlayerName(val);
    try {
      localStorage.setItem('ringfall_callsign', val);
    } catch {
      // ignore
    }
  };

  const handleCreateRoom = () => {
    setLobbyError(null);
    sendWs({
      type: 'room:create',
      name: createName.trim() || 'Ring Arena',
      mapId: createMap,
      mode: createMode,
      playerName: playerName.trim() || 'Spartan',
    });
  };

  const handleJoinRoom = (code: string) => {
    setLobbyError(null);
    sendWs({
      type: 'room:join',
      code: code.trim().toUpperCase(),
      playerName: playerName.trim() || 'Spartan',
    });
  };

  const handleExitMatch = () => {
    if (hud?.playMode === 'multiplayer') {
      sendWs({ type: 'room:leave' });
      disposeEngine();
      setScreen('multiplayer');
    } else if (hud?.playMode === 'history') {
      disposeEngine();
      setScreen('history');
    } else {
      disposeEngine();
      setScreen('multiplayer');
    }
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090d14] text-slate-100">
      {/* Dedicated WebGL Mount Layer */}
      <div
        ref={canvasMountRef}
        className={`fixed inset-0 z-10 ${screen === 'playing' ? 'block' : 'hidden'}`}
      />

      {/* In-Game HUD Overlay */}
      {screen === 'playing' && hud && (
        <HudOverlay
          hud={hud}
          onResume={() => engineRef.current?.requestPointerLock()}
          onExit={handleExitMatch}
          onOpenControllers={() => {
            engineRef.current?.setPaused(true);
            setShowControllers(true);
          }}
          onRematch={
            hud.playMode === 'multiplayer'
              ? () => sendWs({ type: 'room:rematch' })
              : () => launchEngine({ playMode: 'splitscreen', mapId: splitMap })
          }
          onNextChapter={(nextId) => {
            const ch = CAMPAIGN_CHAPTERS.find((c) => c.id === nextId);
            if (ch) launchEngine({ playMode: 'history', mapId: ch.mapId, chapterId: ch.id });
          }}
        />
      )}

      {/* Menu / History / Multiplayer Screens */}
      {screen !== 'playing' && (
        <div className="relative w-full h-full overflow-y-auto">
          {/* Background Hero Artwork */}
          <div className="fixed inset-0 z-0 pointer-events-none">
            <img
              src={HERO_IMG}
              alt="Orbital ring horizon above a dark bastion"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-55"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(9,13,20,0.82) 0%, rgba(9,13,20,0.52) 45%, rgba(9,13,20,0.94) 100%)',
              }}
            />
          </div>

          {/* 3-Zone Top Bar */}
          <header className="relative z-10 flex items-center justify-between gap-8 px-6 md:px-10 py-5 border-b border-white/10">
            <button
              onClick={() => setScreen('menu')}
              className="font-display text-xl font-bold tracking-[0.12em] text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              RINGFALL
            </button>

            <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
              <button
                onClick={() => setScreen('history')}
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  screen === 'history' ? 'text-white underline underline-offset-8 decoration-sky-400' : ''
                }`}
              >
                History
              </button>
              <button
                onClick={() => setScreen('multiplayer')}
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  screen === 'multiplayer' ? 'text-white underline underline-offset-8 decoration-sky-400' : ''
                }`}
              >
                Multiplayer
              </button>
              <button
                onClick={() => setShowControllers(true)}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Controllers
              </button>
              <button
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                <span>{muted ? 'Muted' : 'Audio'}</span>
              </button>
            </nav>

            <button
              onClick={() => {
                const ch = CAMPAIGN_CHAPTERS[0];
                launchEngine({ playMode: 'history', mapId: ch.mapId, chapterId: ch.id });
              }}
              className="px-5 py-2 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Play Campaign
            </button>
          </header>

          {/* HOME MENU */}
          {screen === 'menu' && (
            <main className="relative z-10 max-w-6xl mx-auto px-6 md:px-10 pt-20 pb-20">
              <div className="max-w-2xl">
                <p className="text-sm text-sky-300 font-medium tracking-wide">
                  WebGL Arena &amp; Campaign Shooter · Xbox 360 Wireless (045e:0719)
                </p>
                <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight text-white mt-3 leading-[1.06] [text-wrap:balance]">
                  Hold the ring across three worlds.
                </h1>
                <p className="text-base text-slate-300 mt-5 max-w-xl leading-relaxed">
                  Fight through the 3-chapter History campaign, jump into real-time WebSocket multiplayer arenas,
                  or pair up to four Xbox 360 wireless controllers for local split-screen.
                </p>

                <div className="flex flex-wrap items-center gap-4 mt-9">
                  <button
                    onClick={() => setScreen('history')}
                    className="px-7 py-3 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    History Mode
                  </button>
                  <button
                    onClick={() => setScreen('multiplayer')}
                    className="px-7 py-3 rounded-md border border-white/25 hover:border-sky-300 bg-slate-950/55 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Multiplayer Lobby
                  </button>
                  <button
                    onClick={() => setShowControllers(true)}
                    className="px-5 py-3 rounded-md border border-white/15 hover:border-white/35 bg-slate-950/40 text-slate-200 text-sm transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Gamepad2 className="w-4 h-4 text-sky-300" />
                    Controller Setup
                  </button>
                </div>
              </div>

              {/* Clean 3-column feature strip */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-20 border-t border-white/10 pt-8">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">01. History Campaign</h2>
                  <p className="text-sm text-slate-300/85 mt-1.5 leading-relaxed">
                    Three scripted chapters across Station 04, the Shattered Monolith, and the Citadel Spire with waves, beacons, and boss combat.
                  </p>
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">02. Live Multiplayer</h2>
                  <p className="text-sm text-slate-300/85 mt-1.5 leading-relaxed">
                    Server-synced Slayer, Team Slayer, and King of the Hill matches over WebSockets with room codes and instant respawns.
                  </p>
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">03. Xbox 360 Wireless</h2>
                  <p className="text-sm text-slate-300/85 mt-1.5 leading-relaxed">
                    Tuned for USB adapter ID 045e:0719 with standard and Linux xpad raw axis mapping, rumble, Bumper Jumper, and 2P split-screen.
                  </p>
                </div>
              </div>
            </main>
          )}

          {/* HISTORY (CAMPAIGN) SCREEN */}
          {screen === 'history' && (
            <main className="relative z-10 max-w-6xl mx-auto px-6 md:px-10 py-12 animate-panel-in">
              <div className="flex flex-wrap items-end justify-between gap-6 pb-6 border-b border-white/10">
                <div>
                  <h1 className="font-display text-3xl md:text-4xl font-bold text-white">History Mode</h1>
                  <p className="text-sm text-slate-300 mt-1.5">
                    Select a chapter and difficulty. Best times and scores save automatically in your browser.
                  </p>
                </div>

                {/* Difficulty segmented control */}
                <div className="flex items-center gap-1 p-1 rounded-md bg-slate-900/90 border border-white/10">
                  {(['normal', 'heroic', 'legendary'] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      onClick={() => setDifficulty(d)}
                      className={`px-4 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        difficulty === d
                          ? 'bg-amber-400 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {DIFFICULTY_SCALING[d].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-8">
                {CAMPAIGN_CHAPTERS.map((ch) => {
                  const rec = records[ch.id];
                  return (
                    <article
                      key={ch.id}
                      className="rounded-lg border border-white/10 overflow-hidden bg-[#0c1422]/90 flex flex-col"
                    >
                      <div className="aspect-video w-full overflow-hidden bg-slate-900">
                        <img
                          src={ch.image}
                          alt={ch.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-5 flex flex-col flex-1">
                        <div className="text-xs text-slate-400">
                          {ch.numeral} · {ch.location}
                        </div>
                        <h2 className="font-display text-xl font-semibold text-white mt-1">
                          {ch.title}
                        </h2>
                        <p className="text-sm text-slate-300/90 mt-2 leading-relaxed flex-1">
                          {ch.summary}
                        </p>
                        <div className="text-xs text-slate-400 mt-4 pt-3 border-t border-white/10 font-mono-num">
                          {rec?.completed
                            ? `Cleared (${rec.bestDifficulty}) · Best ${formatTime(rec.bestTimeSec)} · ${rec.bestScore} pts`
                            : 'Not yet cleared'}
                        </div>
                        <button
                          onClick={() => launchEngine({ playMode: 'history', mapId: ch.mapId, chapterId: ch.id })}
                          className="mt-4 w-full py-2.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
                        >
                          Start Chapter
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </main>
          )}

          {/* MULTIPLAYER LOBBY */}
          {screen === 'multiplayer' && (
            <main className="relative z-10 max-w-6xl mx-auto px-6 md:px-10 py-12 animate-panel-in">
              <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-white/10">
                <div>
                  <h1 className="font-display text-3xl md:text-4xl font-bold text-white">Multiplayer</h1>
                  <p className="text-sm text-slate-300 mt-1.5">
                    Online WebSocket arenas or local 2-player split-screen for Xbox 360 wireless controllers.
                  </p>
                </div>
                <div className="text-xs font-mono-num text-slate-300">
                  {wsConnected ? 'Server connected' : 'Connecting to server...'}
                </div>
              </div>

              {lobbyError && (
                <div className="mt-5 px-4 py-2.5 rounded-md border border-red-400/40 bg-red-950/50 text-xs text-red-200">
                  {lobbyError}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8">
                {/* Create / Join Column */}
                <section className="lg:col-span-5 space-y-6">
                  <div className="p-6 rounded-lg border border-white/10 bg-[#0c1422]/92 space-y-4">
                    <h2 className="font-display text-lg font-semibold text-white">Host Online Room</h2>
                    <label className="block text-xs text-slate-300">
                      Callsign
                      <input
                        value={playerName}
                        onChange={(e) => persistCallsign(e.target.value)}
                        maxLength={18}
                        className="mt-1.5 w-full px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-400"
                      />
                    </label>
                    <label className="block text-xs text-slate-300">
                      Room Name
                      <input
                        value={createName}
                        onChange={(e) => setCreateName(e.target.value)}
                        maxLength={28}
                        className="mt-1.5 w-full px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-400"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block text-xs text-slate-300">
                        Map
                        <select
                          value={createMap}
                          onChange={(e) => setCreateMap(e.target.value as MapId)}
                          className="mt-1.5 w-full px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-400"
                        >
                          {MAP_LIST.map((m) => (
                            <option key={m.id} value={m.id}>{m.name}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs text-slate-300">
                        Mode
                        <select
                          value={createMode}
                          onChange={(e) => setCreateMode(e.target.value as GameMode)}
                          className="mt-1.5 w-full px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-400"
                        >
                          <option value="slayer">Slayer</option>
                          <option value="team_slayer">Team Slayer</option>
                          <option value="koth">King of the Hill</option>
                        </select>
                      </label>
                    </div>
                    <button
                      onClick={handleCreateRoom}
                      disabled={!wsConnected}
                      className="w-full py-2.5 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
                    >
                      Create &amp; Join Match
                    </button>
                  </div>

                  {/* Local 2P Split-Screen Box */}
                  <div className="p-6 rounded-lg border border-amber-400/25 bg-[#0c1422]/92 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-white">Local 2P Split-Screen</h2>
                      <Users className="w-4 h-4 text-amber-300" />
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Play side-by-side on one screen with two Xbox 360 controllers on your 045e:0719 wireless receiver, or Slot 1 controller against keyboard.
                    </p>
                    <label className="block text-xs text-slate-300">
                      Arena Map
                      <select
                        value={splitMap}
                        onChange={(e) => setSplitMap(e.target.value as MapId)}
                        className="mt-1.5 w-full px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-400"
                      >
                        {MAP_LIST.map((m) => (
                          <option key={m.id} value={m.id}>{m.name} — {m.subtitle}</option>
                        ))}
                      </select>
                    </label>
                    <button
                      onClick={() => launchEngine({ playMode: 'splitscreen', mapId: splitMap })}
                      className="w-full py-2.5 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
                    >
                      Launch Split-Screen
                    </button>
                  </div>
                </section>

                {/* Active Rooms & Code Join */}
                <section className="lg:col-span-7 p-6 rounded-lg border border-white/10 bg-[#0c1422]/92 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
                    <h2 className="font-display text-lg font-semibold text-white">Active Rooms</h2>
                    <button
                      onClick={() => sendWs({ type: 'lobby:list' })}
                      className="flex items-center gap-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Refresh
                    </button>
                  </div>

                  {/* Join by Room Code */}
                  <div className="flex gap-2 mt-4">
                    <input
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="4-letter room code"
                      maxLength={4}
                      className="flex-1 px-3 py-2 rounded-md bg-slate-900 border border-slate-700 font-mono-num text-sm text-white uppercase tracking-widest focus:outline-none focus:border-sky-400"
                    />
                    <button
                      onClick={() => handleJoinRoom(joinCode)}
                      disabled={joinCode.trim().length < 4 || !wsConnected}
                      className="px-5 py-2 rounded-md border border-sky-400/50 hover:bg-sky-500 hover:text-slate-950 disabled:opacity-40 text-sky-300 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Join Code
                    </button>
                  </div>

                  <div className="mt-5 flex-1 space-y-2.5">
                    {rooms.length === 0 ? (
                      <div className="py-14 text-center text-sm text-slate-400 border border-dashed border-slate-800 rounded-md">
                        No live rooms open right now. Create a room on the left and share its 4-letter code.
                      </div>
                    ) : (
                      rooms.map((r) => (
                        <div
                          key={r.code}
                          className="flex items-center justify-between gap-4 p-4 rounded-md bg-slate-900/75 border border-slate-800 hover:border-sky-500/40 transition-colors"
                        >
                          <div>
                            <div className="font-display text-sm font-semibold text-white">
                              {r.name}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5 font-mono-num">
                              Code {r.code} · {MAP_LIST.find((m) => m.id === r.mapId)?.name} · {MODE_LABELS[r.mode]} · {r.playerCount}/{r.maxPlayers} players
                            </div>
                          </div>
                          <button
                            onClick={() => handleJoinRoom(r.code)}
                            className="px-4 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Join
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
            </main>
          )}
        </div>
      )}

      {/* Controller Diagnostic & Config Modal */}
      {showControllers && (
        <ControllerModal
          settings={gpSettings}
          onChange={handleSaveGp}
          onClose={() => setShowControllers(false)}
        />
      )}
    </div>
  );
}
