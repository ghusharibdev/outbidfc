import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import {
  CHAOS_EVENT_LABELS,
  DEFAULT_CHAOS_CONFIG,
  createChaosPreset,
  parseCustomPlayers,
} from '../shared/config';
import { FORMATION_LIST } from '../shared/formations';
import type {
  ChaosEventType,
  FormationKey,
  GameMode,
  PoolSummary,
} from '../shared/types';

interface PoolsPayload {
  fcMobile: { pools: PoolSummary[] };
  fc27: { pools: PoolSummary[] };
}

type PlayStyleKey = 'classic' | 'chaos' | 'pure';

const SAMPLE_CSV = `Name,Pos,OVR,Program,Club,Nation,Price
Petr Cech,GK,124,Winter Wonders,Icons,Czechia,44
Marek Hamsik,CM,124,Winter Wonders,Icons,Slovakia,45
Kolo Toure,CB,123,Winter Wonders,Icons,Ivory Coast,41
Pedri,CM,123,Winter Wonders,Barcelona,Spain,42
Gareth Bale,RW,123,Winter Wonders,Icons,Wales,44
Kylian Mbappe,ST,123,TOTY,Real Madrid,France,45
Lamine Yamal,RW,122,Ballon d'Or,Barcelona,Spain,42
Viktor Gyokeres,ST,122,Winter Wonders,Arsenal,Sweden,39
Paolo Maldini,CB,124,Prime Icon,Icons,Italy,44
Reece James,RB,121,Winter Wonders,Chelsea,England,34
Theo Hernandez,LB,121,Winter Wonders,AC Milan,France,35
Cole Palmer,CAM,121,Winter Wonders,Chelsea,England,36`;

/**
 * Compact interactive `!` guide badge that works on tap/click (mobile)
 * and hover/focus (desktop), closing on outside click or Escape.
 */
const InfoTip: React.FC<{ id: string; text: string }> = ({ id, text }) => {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const open = pinned || hovered;

  useEffect(() => {
    if (!pinned) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setPinned(false);
        setHovered(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setHovered(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [pinned]);

  return (
    <span
      ref={wrapRef}
      className="info-tip-wrap"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        className={`info-tip-btn ${pinned ? 'info-tip-btn-active' : ''}`}
        aria-label={`Help: ${text}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPinned((v) => !v);
        }}
      >
        !
      </button>
      {open && (
        <span id={id} role="tooltip" className="info-tip-popover">
          {text}
        </span>
      )}
    </span>
  );
};

async function fetchWithRetry(
  url: string,
  init?: RequestInit,
  retries = 2,
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, init);
      if (res.status >= 500 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

const LobbyApp: React.FC<{ defaultMode: GameMode }> = ({ defaultMode }) => {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [playStyle, setPlayStyle] = useState<PlayStyleKey>('classic');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [mode, setMode] = useState<GameMode>(defaultMode);
  const [pools, setPools] = useState<PoolsPayload | null>(null);
  const [hostName, setHostName] = useState('Manager');
  const [poolId, setPoolId] = useState(
    defaultMode === 'fc-27' ? 'fc27-world-cup' : 'fcm-weekly-meta',
  );
  const [formation, setFormation] = useState<FormationKey>('4-3-3');
  const [budget, setBudget] = useState(defaultMode === 'fc-27' ? 200 : 260);
  const [timerSec, setTimerSec] = useState(12);
  const [increment, setIncrement] = useState(5);
  const [reserve, setReserve] = useState(defaultMode === 'fc-27' ? 4 : 5);
  const [totalLots, setTotalLots] = useState(36);
  const [botCount, setBotCount] = useState(0);
  const [mysteryEnabled, setMysteryEnabled] = useState(true);
  const [stealTokens, setStealTokens] = useState(1);
  const [priceDropEnabled, setPriceDropEnabled] = useState(true);
  const [chaosEnabled, setChaosEnabled] = useState(true);
  const [chaosFreq, setChaosFreq] = useState<'low' | 'medium' | 'high'>('medium');
  const [chaosTypes, setChaosTypes] = useState<Record<ChaosEventType, boolean>>(
    DEFAULT_CHAOS_CONFIG.types,
  );
  const [customRaw, setCustomRaw] = useState(SAMPLE_CSV);
  const [useCustomPool, setUseCustomPool] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [joinSpectate, setJoinSpectate] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchWithRetry('/api/pools')
      .then((r) => r.json() as Promise<PoolsPayload>)
      .then((data) => setPools(data))
      .catch(() => {
        // Ignore transient fetch issues; server validates poolId
      });
  }, []);

  const modePools =
    mode === 'fc-mobile' ? (pools?.fcMobile.pools ?? []) : (pools?.fc27.pools ?? []);

  const selectedPoolObj = modePools.find((p) => p.id === poolId);

  const switchMode = (next: GameMode) => {
    setMode(next);
    setUseCustomPool(false);
    const list = next === 'fc-mobile' ? pools?.fcMobile.pools : pools?.fc27.pools;
    if (list && list.length > 0) {
      setPoolId(list[0].id);
      setBudget(list[0].defaultBudget);
      setReserve(list[0].defaultReserve);
      setIncrement(list[0].defaultIncrement);
    } else {
      setPoolId(next === 'fc-27' ? 'fc27-world-cup' : 'fcm-weekly-meta');
      setBudget(next === 'fc-27' ? 200 : 260);
      setReserve(next === 'fc-27' ? 4 : 5);
    }
  };

  const applyPlayStyle = (style: PlayStyleKey) => {
    setPlayStyle(style);
    setError(null);
    if (style === 'classic') {
      const defBudget = selectedPoolObj?.defaultBudget ?? (mode === 'fc-27' ? 200 : 260);
      setBudget(defBudget);
      setTimerSec(12);
      setIncrement(selectedPoolObj?.defaultIncrement ?? 5);
      setReserve(selectedPoolObj?.defaultReserve ?? (mode === 'fc-27' ? 4 : 5));
      setTotalLots(36);
      setMysteryEnabled(true);
      setStealTokens(1);
      setPriceDropEnabled(true);
      setChaosEnabled(true);
      setChaosFreq('medium');
      setChaosTypes({ ...DEFAULT_CHAOS_CONFIG.types });
    } else if (style === 'chaos') {
      const preset = createChaosPreset(mode);
      if (preset.startingBudget) setBudget(preset.startingBudget);
      if (preset.bidTimerSec) setTimerSec(preset.bidTimerSec);
      if (preset.bidIncrement) setIncrement(preset.bidIncrement);
      if (preset.minReservePerSlot) setReserve(preset.minReservePerSlot);
      if (preset.totalLots) setTotalLots(preset.totalLots);
      setMysteryEnabled(true);
      setStealTokens(2);
      setPriceDropEnabled(true);
      setChaosEnabled(true);
      setChaosFreq('high');
      setChaosTypes({ ...DEFAULT_CHAOS_CONFIG.types });
    } else {
      const defBudget = selectedPoolObj?.defaultBudget ?? (mode === 'fc-27' ? 200 : 260);
      setBudget(defBudget);
      setTimerSec(12);
      setIncrement(selectedPoolObj?.defaultIncrement ?? 5);
      setReserve(selectedPoolObj?.defaultReserve ?? (mode === 'fc-27' ? 4 : 5));
      setTotalLots(36);
      setMysteryEnabled(false);
      setStealTokens(1);
      setPriceDropEnabled(true);
      setChaosEnabled(false);
    }
  };

  const handleCreate = async () => {
    setError(null);
    setSubmitting(true);
    try {
      let customPlayers = undefined;
      if (useCustomPool) {
        const parsed = parseCustomPlayers(customRaw);
        if (parsed.error) {
          setError(parsed.error);
          setSubmitting(false);
          return;
        }
        customPlayers = parsed.players;
      }

      const res = await fetchWithRetry('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostName: hostName.trim() || 'Host',
          customPlayers,
          config: {
            mode,
            poolId: useCustomPool ? 'custom' : poolId,
            formation,
            startingBudget: budget,
            bidTimerSec: timerSec,
            bidIncrement: increment,
            minReservePerSlot: reserve,
            totalLots,
            botCount,
            mysteryEnabled,
            mysteryChance: playStyle === 'chaos' ? 0.3 : 0.25,
            stealTokens,
            priceDropEnabled,
            priceDropPercent: 25,
            chaos: {
              enabled: chaosEnabled,
              frequency: chaosFreq,
              types: chaosTypes,
            },
          },
        }),
      });
      const data = (await res.json()) as {
        code?: string;
        hostId?: string;
        hostToken?: string;
        state?: unknown;
        error?: string;
      };
      if (!res.ok || !data.code) {
        setError(data.error ?? 'Failed to create room.');
        setSubmitting(false);
        return;
      }
      if (data.hostId && data.hostToken) {
        localStorage.setItem(
          `outbidfc_auth_${data.code}`,
          JSON.stringify({
            managerId: data.hostId,
            token: data.hostToken,
            name: hostName.trim() || 'Host',
          }),
        );
      }
      if (data.state) {
        try {
          sessionStorage.setItem(`outbidfc_room_cache_${data.code}`, JSON.stringify(data.state));
        } catch {
          // Ignore storage quota errors
        }
      }
      window.location.href = `/room/${data.code}`;
    } catch {
      setError('Connection hiccup while creating your room. Check your signal and tap Start again.');
      setSubmitting(false);
    }
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length < 4) {
      setError('Enter a valid room code (e.g. AB12CD).');
      return;
    }
    const qs = new URLSearchParams();
    if (joinName.trim()) qs.set('name', joinName.trim());
    if (joinSpectate) qs.set('obs', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    window.location.href = `/room/${cleaned}${suffix}`;
  };

  const summaryBits = [
    botCount === 0 ? 'Friends only (0 bots)' : `${botCount} AI bot${botCount === 1 ? '' : 's'}`,
    `$${budget}M budget`,
    `${timerSec}s timer`,
    stealTokens === 0 ? 'Steals off' : `${stealTokens} steal${stealTokens === 1 ? '' : 's'}`,
    mysteryEnabled ? 'Mystery ON' : 'Mystery OFF',
    chaosEnabled ? `${chaosFreq} chaos` : 'Chaos OFF',
  ];

  return (
    <div className="surface-card lobby-card">
      <div className="lobby-header-bar">
        <div className="lobby-tabs lobby-tabs-2">
          <button
            type="button"
            className={`btn btn-sm ${tab === 'create' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setTab('create');
              setError(null);
            }}
          >
            Create Room
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'join' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setTab('join');
              setError(null);
            }}
          >
            Join by Code
          </button>
        </div>
        <span className="lobby-instant-pill">⚡ Best defaults pre-loaded</span>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            marginBottom: 16,
            padding: '10px 14px',
            borderRadius: 10,
            background: 'rgba(244,63,94,0.12)',
            border: '1px solid rgba(244,63,94,0.35)',
            color: '#fda4af',
            fontSize: '0.88rem',
          }}
        >
          {error}
        </div>
      )}

      {tab === 'join' ? (
        <form onSubmit={handleJoin} style={{ display: 'grid', gap: 14, maxWidth: 480 }}>
          <div>
            <label className="field-label" htmlFor="join-code">
              Room Code
            </label>
            <input
              id="join-code"
              className="input tabular"
              placeholder="e.g. K7M9QP"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              maxLength={8}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="join-name">
              Your Manager Name
            </label>
            <input
              id="join-name"
              className="input"
              placeholder="Enter nickname"
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
              maxLength={22}
            />
          </div>
          <label
            className={`toggle-chip ${joinSpectate ? 'toggle-chip-amber' : ''}`}
            style={{ width: 'fit-content' }}
          >
            <input
              type="checkbox"
              checked={joinSpectate}
              onChange={(e) => setJoinSpectate(e.target.checked)}
              style={{ display: 'none' }}
            />
            {joinSpectate ? '✓ Joining as OBS Spectator' : 'Join as OBS Spectator'}
          </label>
          <button type="submit" className="btn btn-primary btn-lg">
            Enter Auction Room →
          </button>
        </form>
      ) : (
        <div style={{ display: 'grid', gap: 18 }}>
          {/* 1-Click Rule Style Presets */}
          <div>
            <div className="field-label-row">
              <span className="field-label" style={{ marginBottom: 0 }}>
                1. Pick a Rule Style
              </span>
              <InfoTip
                id="tip-playstyle"
                text="Presets only adjust game rules (chaos, mystery, timer & steals). They never change your AI Bots setting below."
              />
            </div>
            <div className="playstyle-grid">
              <button
                type="button"
                className={`playstyle-card ${playStyle === 'classic' ? 'playstyle-active' : ''}`}
                onClick={() => applyPlayStyle('classic')}
              >
                <div className="playstyle-head">
                  <strong>Classic Draft</strong>
                  <span className="pill pill-emerald">Default</span>
                </div>
                <p>Balanced budget, Mystery ON, 1 Steal &amp; medium chaos twists.</p>
              </button>

              <button
                type="button"
                className={`playstyle-card ${playStyle === 'chaos' ? 'playstyle-active-amber' : ''}`}
                onClick={() => applyPlayStyle('chaos')}
              >
                <div className="playstyle-head">
                  <strong>Chaos Arena</strong>
                  <span className="pill pill-amber">Creators</span>
                </div>
                <p>High chaos twists, 2 Steals, fast 10s timer &amp; big drama.</p>
              </button>

              <button
                type="button"
                className={`playstyle-card ${playStyle === 'pure' ? 'playstyle-active-cyan' : ''}`}
                onClick={() => applyPlayStyle('pure')}
              >
                <div className="playstyle-head">
                  <strong>Pure Skill</strong>
                  <span className="pill pill-cyan">Competitive</span>
                </div>
                <p>No Chaos Events, no Mystery cards — pure valuation &amp; bidding.</p>
              </button>
            </div>
          </div>

          {/* Dedicated Opponents / AI Bots Picker (decoupled from Rule Style) */}
          <div>
            <div className="field-label-row">
              <span className="field-label" style={{ marginBottom: 0 }}>
                2. Opponents (AI Bots)
              </span>
              <InfoTip
                id="tip-bots"
                text="Default is Friends Only (0 Bots) so no bots surprise you. Add 1–3 smart AI bots anytime for solo practice or extra rivals."
              />
            </div>
            <div className="bot-picker-grid" role="group" aria-label="AI Bots">
              {(
                [
                  { count: 0, title: 'Friends Only', sub: '0 AI Bots' },
                  { count: 1, title: '+1 AI Bot', sub: '1 AI rival' },
                  { count: 2, title: '+2 AI Bots', sub: '2 AI rivals' },
                  { count: 3, title: '+3 AI Bots', sub: '3 AI rivals' },
                ] as const
              ).map((opt) => {
                const active = botCount === opt.count;
                const activeClass = active
                  ? opt.count === 0
                    ? 'bot-pill-active'
                    : 'bot-pill-active-cyan'
                  : '';
                return (
                  <button
                    key={opt.count}
                    type="button"
                    aria-pressed={active}
                    className={`bot-pill ${activeClass}`}
                    onClick={() => setBotCount(opt.count)}
                  >
                    <strong>{opt.title}</strong>
                    <span>{opt.sub}</span>
                  </button>
                );
              })}
            </div>
            <p className="bot-helper-note">
              {botCount === 0
                ? 'Real players only — no AI bots will join. Share your room code with friends (you can still add bots inside the lobby).'
                : `${botCount} smart AI bot${botCount === 1 ? '' : 's'} enabled — friends can still join with your room code too.`}
            </p>
          </div>

          {/* 4 Essential Simple Fields */}
          <div className="lobby-grid-simple">
            <div>
              <label className="field-label" htmlFor="host-name">
                Your Name
              </label>
              <input
                id="host-name"
                className="input"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                maxLength={22}
                placeholder="Host name"
              />
            </div>

            <div>
              <span className="field-label">Game Mode</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${mode === 'fc-mobile' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ minHeight: 42 }}
                  onClick={() => switchMode('fc-mobile')}
                >
                  FC Mobile
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${mode === 'fc-27' ? 'btn-amber' : 'btn-secondary'}`}
                  style={{ minHeight: 42 }}
                  onClick={() => switchMode('fc-27')}
                >
                  EA FC 27
                </button>
              </div>
            </div>

            <div>
              <div className="field-label-row">
                <label className="field-label" htmlFor="pool-select" style={{ marginBottom: 0 }}>
                  Player Pool
                </label>
                <InfoTip
                  id="tip-pool"
                  text="Choose which players appear in the auction. Winter Wonders & S27 Meta mixes the newest Winter Wonders drop with TOTY, UCL & Icons."
                />
              </div>
              <select
                id="pool-select"
                className="select"
                value={useCustomPool ? 'custom' : poolId}
                onChange={(e) => {
                  const id = e.target.value;
                  if (id === 'custom') {
                    setUseCustomPool(true);
                    return;
                  }
                  setUseCustomPool(false);
                  setPoolId(id);
                  const found = modePools.find((p) => p.id === id);
                  if (found) {
                    setBudget(found.defaultBudget);
                    setReserve(found.defaultReserve);
                    setIncrement(found.defaultIncrement);
                  }
                }}
              >
                {modePools.length === 0 ? (
                  <option value={poolId}>
                    {mode === 'fc-mobile' ? 'Winter Wonders & S27 Meta' : 'EA FC 27 Official Stars'}
                  </option>
                ) : (
                  modePools.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.ovrRange} OVR · {p.playerCount} cards)
                    </option>
                  ))
                )}
                <option value="custom">+ Import Custom CSV / JSON Pool…</option>
              </select>
            </div>

            <div>
              <div className="field-label-row">
                <label className="field-label" htmlFor="formation-select" style={{ marginBottom: 0 }}>
                  Formation
                </label>
                <InfoTip
                  id="tip-formation"
                  text="Players are automatically placed in their best matching real position (RB at RB, LB at LB, RM at RM, ST at ST). You can also swap slots anytime."
                />
              </div>
              <select
                id="formation-select"
                className="select"
                value={formation}
                onChange={(e) => setFormation(e.target.value as FormationKey)}
              >
                {FORMATION_LIST.map((f) => (
                  <option key={f} value={f}>
                    {f} (11 slots)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {useCustomPool && (
            <div>
              <div className="field-label-row">
                <label className="field-label" htmlFor="custom-pool-text" style={{ marginBottom: 0 }}>
                  Paste CSV or JSON Player Pool
                </label>
                <InfoTip
                  id="tip-custom"
                  text="Paste at least 4 rows formatted as Name,Pos,OVR,Program,Club,Nation,Price — or a JSON array."
                />
              </div>
              <textarea
                id="custom-pool-text"
                className="textarea tabular"
                rows={7}
                value={customRaw}
                onChange={(e) => setCustomRaw(e.target.value)}
                style={{ fontSize: '0.82rem' }}
              />
            </div>
          )}

          {/* Collapsible Customize Rules Drawer */}
          <div className="advanced-wrap">
            <button
              type="button"
              className="advanced-toggle"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <span>⚙ Customize Rules (Optional)</span>
              <span className="advanced-chevron">{showAdvanced ? '▲ Hide' : '▼ Adjust'}</span>
            </button>

            {showAdvanced && (
              <div className="advanced-body">
                <div className="lobby-grid-nums">
                  <div>
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="budget-input" style={{ marginBottom: 0 }}>
                        Budget ($M)
                      </label>
                      <InfoTip
                        id="tip-budget"
                        text="Total cash each manager gets to sign 11 players. Leave default for balanced bidding."
                      />
                    </div>
                    <input
                      id="budget-input"
                      type="number"
                      className="input tabular"
                      min={80}
                      max={800}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="timer-input" style={{ marginBottom: 0 }}>
                        Timer (sec)
                      </label>
                      <InfoTip
                        id="tip-timer"
                        text="Countdown before sold. Resets briefly on late bids to prevent last-second snipes (10–12s recommended)."
                      />
                    </div>
                    <input
                      id="timer-input"
                      type="number"
                      className="input tabular"
                      min={6}
                      max={30}
                      value={timerSec}
                      onChange={(e) => setTimerSec(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="inc-input" style={{ marginBottom: 0 }}>
                        Bid Step ($M)
                      </label>
                      <InfoTip
                        id="tip-inc"
                        text="Minimum amount each new bid must raise. $5M keeps rounds fast."
                      />
                    </div>
                    <input
                      id="inc-input"
                      type="number"
                      className="input tabular"
                      min={1}
                      max={25}
                      value={increment}
                      onChange={(e) => setIncrement(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <div className="field-label-row">
                      <label className="field-label" htmlFor="steal-select" style={{ marginBottom: 0 }}>
                        Steal Tokens
                      </label>
                      <InfoTip
                        id="tip-steals"
                        text="Hijack a rival's winning player for +15% inside a 6.5s Steal Window after the hammer drops."
                      />
                    </div>
                    <select
                      id="steal-select"
                      className="select tabular"
                      value={stealTokens}
                      onChange={(e) => setStealTokens(Number(e.target.value))}
                    >
                      <option value={0}>0 (Off)</option>
                      <option value={1}>1 token</option>
                      <option value={2}>2 tokens</option>
                      <option value={3}>3 tokens</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <span className="toggle-with-tip">
                    <button
                      type="button"
                      className={`toggle-chip ${mysteryEnabled ? 'toggle-chip-on' : ''}`}
                      onClick={() => setMysteryEnabled((v) => !v)}
                    >
                      {mysteryEnabled ? '✓' : '○'} Mystery Cards
                    </button>
                    <InfoTip
                      id="tip-mystery"
                      text="Hides the player's name & OVR (shows position only) until sold or stolen."
                    />
                  </span>

                  <span className="toggle-with-tip">
                    <button
                      type="button"
                      className={`toggle-chip ${priceDropEnabled ? 'toggle-chip-on' : ''}`}
                      onClick={() => setPriceDropEnabled((v) => !v)}
                    >
                      {priceDropEnabled ? '✓' : '○'} Unsold Price Cuts
                    </button>
                    <InfoTip
                      id="tip-pricedrop"
                      text="Unsold players wait until the Accelerated Round at the end (25% cheaper) — only if managers still need their position. Zero mid-auction repeats!"
                    />
                  </span>

                  <span className="toggle-with-tip">
                    <button
                      type="button"
                      className={`toggle-chip ${chaosEnabled ? 'toggle-chip-amber' : ''}`}
                      onClick={() => setChaosEnabled((v) => !v)}
                    >
                      {chaosEnabled ? '✓' : '○'} Chaos Events
                    </button>
                    <InfoTip
                      id="tip-chaos"
                      text="Mid-auction twists like Transfer Bans, Sponsor Cash, Budget Cuts & 2× Value Lots. Toggle any event ON/OFF below."
                    />
                  </span>

                  {chaosEnabled && (
                    <select
                      className="select"
                      value={chaosFreq}
                      onChange={(e) => setChaosFreq(e.target.value as 'low' | 'medium' | 'high')}
                      style={{ width: 'auto', padding: '6px 10px', fontSize: '0.8rem' }}
                      aria-label="Chaos event frequency"
                    >
                      <option value="low">Low freq</option>
                      <option value="medium">Medium freq</option>
                      <option value="high">High chaos</option>
                    </select>
                  )}
                </div>

                {chaosEnabled && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {(Object.keys(CHAOS_EVENT_LABELS) as ChaosEventType[]).map((key) => {
                      const info = CHAOS_EVENT_LABELS[key];
                      const active = chaosTypes[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`toggle-chip ${active ? 'toggle-chip-on' : ''}`}
                          style={{ fontSize: '0.75rem', padding: '5px 10px' }}
                          title={info.effect}
                          onClick={() =>
                            setChaosTypes((prev) => ({ ...prev, [key]: !prev[key] }))
                          }
                        >
                          {active ? '✓' : '×'} {info.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Plain-English Ready Summary Bar */}
          <div className="lobby-summary-bar" aria-live="polite">
            <span className="lobby-summary-dot" />
            <span>
              <strong>Ready:</strong> {summaryBits.join(' · ')}
            </span>
          </div>

          <div className="lobby-cta-row">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              style={{ flex: '1 1 260px' }}
              disabled={submitting}
              onClick={handleCreate}
            >
              {submitting ? 'Creating Room…' : 'Start Live Auction Room →'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const rootEl = document.getElementById('lobby-root');
if (rootEl) {
  const modeAttr = rootEl.getAttribute('data-default-mode');
  const defaultMode: GameMode = modeAttr === 'fc-27' ? 'fc-27' : 'fc-mobile';
  createRoot(rootEl).render(<LobbyApp defaultMode={defaultMode} />);
}
