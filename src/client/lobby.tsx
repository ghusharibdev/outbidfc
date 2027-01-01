import React, { useEffect, useState } from 'react';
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

const SAMPLE_CSV = `Name,Pos,OVR,Program,Club,Nation,Price
Kylian Mbappe,ST,123,TOTY,Real Madrid,France,47
Lamine Yamal,RW,122,Ballon d'Or,Barcelona,Spain,43
Ruud Gullit,CM,124,TOTY Icon,Icons,Netherlands,48
Paolo Maldini,CB,124,Ballon d'Or,Icons,Italy,42
Lev Yashin,GK,123,Ballon d'Or,Icons,USSR,36
Pedri,CM,120,UCL Live,Barcelona,Spain,31
Virgil van Dijk,CB,122,TOTY,Liverpool,Netherlands,37
Achraf Hakimi,RB,120,TOTY,PSG,Morocco,30
Theo Hernandez,LB,119,Winter Wonders,AC Milan,France,27
Jude Bellingham,CAM,122,TOTY,Real Madrid,England,39
Vinicius Jr,LW,122,UCL Live,Real Madrid,Brazil,42
Gianluigi Buffon,GK,122,Winter Wonders,Icons,Italy,34`;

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
  const [tab, setTab] = useState<'create' | 'join' | 'custom'>('create');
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
  const [botCount, setBotCount] = useState(2);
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
    }
  };

  const applyChaosPreset = () => {
    const preset = createChaosPreset(mode);
    if (preset.poolId) setPoolId(preset.poolId);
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
    setUseCustomPool(false);
    setTab('create');
    setError(null);
  };

  const handleCreate = async (overrideBotCount?: number) => {
    setError(null);
    setSubmitting(true);
    try {
      let customPlayers = undefined;
      if (useCustomPool || tab === 'custom') {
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
            poolId: useCustomPool || tab === 'custom' ? 'custom' : poolId,
            formation,
            startingBudget: budget,
            bidTimerSec: timerSec,
            bidIncrement: increment,
            minReservePerSlot: reserve,
            totalLots,
            botCount: overrideBotCount ?? botCount,
            mysteryEnabled,
            mysteryChance: 0.28,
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
      setError('Connection hiccup while creating your room. Check your signal and tap Create again.');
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

  return (
    <div className="surface-card lobby-card">
      <div className="lobby-header-bar">
        <div className="lobby-tabs">
          <button
            type="button"
            className={`btn btn-sm ${tab === 'create' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setTab('create');
              setUseCustomPool(false);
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
          <button
            type="button"
            className={`btn btn-sm ${tab === 'custom' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setTab('custom');
              setUseCustomPool(true);
              setError(null);
            }}
          >
            Custom Pool
          </button>
        </div>

        <button type="button" className="btn btn-amber btn-sm" onClick={applyChaosPreset}>
          ⚡ Chaos Arena Preset
        </button>
      </div>

      {error && (
        <div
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
          <div className="lobby-grid-top">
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
              <label className="field-label">Game Mode</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${mode === 'fc-mobile' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => switchMode('fc-mobile')}
                >
                  FC Mobile
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${mode === 'fc-27' ? 'btn-amber' : 'btn-secondary'}`}
                  onClick={() => switchMode('fc-27')}
                >
                  EA FC 27
                </button>
              </div>
            </div>

            {tab === 'create' && (
              <div>
                <label className="field-label" htmlFor="pool-select">
                  Player Pool
                </label>
                <select
                  id="pool-select"
                  className="select"
                  value={poolId}
                  onChange={(e) => {
                    const id = e.target.value;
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
                      {mode === 'fc-mobile' ? 'Season 27 Weekly Meta' : 'World Cup Auction'}
                    </option>
                  ) : (
                    modePools.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.ovrRange} OVR · {p.playerCount} cards)
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div>
              <label className="field-label" htmlFor="formation-select">
                Formation
              </label>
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

          {tab === 'custom' && (
            <div>
              <label className="field-label" htmlFor="custom-pool-text">
                Paste CSV or JSON Player Pool (min 4 cards · Name,Pos,OVR,Program,Club,Nation,Price)
              </label>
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

          <div className="lobby-grid-nums">
            <div>
              <label className="field-label" htmlFor="budget-input">
                Budget ($M)
              </label>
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
              <label className="field-label" htmlFor="timer-input">
                Timer (sec)
              </label>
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
              <label className="field-label" htmlFor="inc-input">
                Bid Step ($M)
              </label>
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
              <label className="field-label" htmlFor="steal-select">
                Steal Tokens
              </label>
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
            <div className="lobby-num-last">
              <label className="field-label" htmlFor="bots-select">
                AI Bots
              </label>
              <select
                id="bots-select"
                className="select tabular"
                value={botCount}
                onChange={(e) => setBotCount(Number(e.target.value))}
              >
                <option value={0}>0 (Friends only)</option>
                <option value={1}>1 AI Bot</option>
                <option value={2}>2 AI Bots</option>
                <option value={3}>3 AI Bots</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className={`toggle-chip ${mysteryEnabled ? 'toggle-chip-on' : ''}`}
              onClick={() => setMysteryEnabled((v) => !v)}
            >
              {mysteryEnabled ? '✓' : '○'} Mystery Cards
            </button>
            <button
              type="button"
              className={`toggle-chip ${priceDropEnabled ? 'toggle-chip-on' : ''}`}
              onClick={() => setPriceDropEnabled((v) => !v)}
            >
              {priceDropEnabled ? '✓' : '○'} Unsold Price Cuts
            </button>
            <button
              type="button"
              className={`toggle-chip ${chaosEnabled ? 'toggle-chip-amber' : ''}`}
              onClick={() => setChaosEnabled((v) => !v)}
            >
              {chaosEnabled ? '✓' : '○'} Unexpected Events
            </button>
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

          <div className="lobby-cta-row">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={submitting}
              onClick={() => handleCreate()}
            >
              {submitting ? 'Creating Room…' : 'Create Live Auction Room →'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-lg"
              disabled={submitting}
              onClick={() => handleCreate(Math.max(2, botCount))}
            >
              Solo Demo vs AI Bots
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
