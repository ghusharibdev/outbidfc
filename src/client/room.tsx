import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { PlayerCardView } from './components/PlayerCard';
import { PitchBoard } from './components/PitchBoard';
import { sounds } from './audio';
import {
  computeMaxBid,
  evaluateSlotFit,
  formatMoney,
  getDealLabel,
  getDealRating,
} from '../shared/formations';
import type {
  ClientWsMessage,
  PlayerCard,
  PublicRoomState,
  ServerWsMessage,
} from '../shared/types';

interface StoredAuth {
  managerId: string;
  token: string;
  name: string;
}

function readInitialRoomState(roomCode: string): PublicRoomState | null {
  try {
    const el = document.getElementById('initial-room-data');
    if (el && el.textContent) {
      const parsed = JSON.parse(el.textContent) as PublicRoomState;
      if (parsed && parsed.code === roomCode) return parsed;
    }
  } catch {
    // Ignore malformed embedded state
  }
  try {
    const cached = sessionStorage.getItem(`outbidfc_room_cache_${roomCode}`);
    if (cached) {
      const parsed = JSON.parse(cached) as PublicRoomState;
      if (parsed && parsed.code === roomCode) return parsed;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function readInitialNotFound(): boolean {
  return document.getElementById('room-root')?.getAttribute('data-not-found') === 'true';
}

function readInitialMyId(roomCode: string, initialRoom: PublicRoomState | null): string | null {
  if (!initialRoom) return null;
  try {
    const raw = localStorage.getItem(`outbidfc_auth_${roomCode}`);
    if (!raw) return null;
    const auth = JSON.parse(raw) as StoredAuth;
    if (auth.managerId && initialRoom.managers.some((m) => m.id === auth.managerId)) {
      return auth.managerId;
    }
  } catch {
    // Ignore parse error
  }
  return null;
}

const PRO_ACCENT_SWATCHES = ['#10b981', '#38bdf8', '#f59e0b', '#f43f5e', '#a78bfa', '#ec4899'];

const RoomApp: React.FC<{ roomCode: string }> = ({ roomCode }) => {
  const qs = useMemo(() => new URLSearchParams(window.location.search), []);
  const initialRoom = useMemo(() => readInitialRoomState(roomCode), [roomCode]);
  const initialNotFound = useMemo(() => readInitialNotFound(), []);
  const [obsMode, setObsMode] = useState(qs.get('obs') === '1');
  const [muted, setMuted] = useState(false);
  const [brandName, setBrandName] = useState('');
  const [obsToken, setObsToken] = useState('');
  const [proActive, setProActive] = useState(false);
  const [proPlan, setProPlan] = useState<'pro' | 'setup' | null>(null);
  const [activeDevices, setActiveDevices] = useState(0);
  const [maxDevices, setMaxDevices] = useState(3);
  const [deviceLimitHit, setDeviceLimitHit] = useState(false);
  const [brandAccent, setBrandAccent] = useState('#10b981');
  const [proModalOpen, setProModalOpen] = useState(false);
  const [proInput, setProInput] = useState('');
  const [proError, setProError] = useState<string | null>(null);
  const [proSaving, setProSaving] = useState(false);
  const [copiedObs, setCopiedObs] = useState(false);

  const [room, setRoom] = useState<PublicRoomState | null>(initialRoom);
  const [notFound, setNotFound] = useState(initialNotFound);
  const [selectedSummaryMgrId, setSelectedSummaryMgrId] = useState<string | null>(null);
  const [myId, setMyId] = useState<string | null>(() => readInitialMyId(roomCode, initialRoom));
  const [isSpectator, setIsSpectator] = useState(false);
  const [connected, setConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [joinName, setJoinName] = useState(qs.get('name') ?? '');
  const [needsJoinPrompt, setNeedsJoinPrompt] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());
  const [mobileTab, setMobileTab] = useState<'stage' | 'pitch' | 'rivals'>('stage');
  const [selectedRivalId, setSelectedRivalId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const serverOffsetRef = useRef<number>(
    initialRoom && typeof initialRoom.serverTime === 'number'
      ? initialRoom.serverTime - Date.now()
      : 0,
  );
  const roomRef = useRef<PublicRoomState | null>(initialRoom);
  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectNowRef = useRef<() => void>(() => {});
  const prevPhaseRef = useRef<string | null>(null);
  const prevBidRef = useRef<number>(0);
  const prevSecRef = useRef<number>(99);

  const authKey = `outbidfc_auth_${roomCode}`;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const sendMsg = useCallback((msg: ClientWsMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  // Local smooth countdown ticker
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 120);
    return () => window.clearInterval(id);
  }, []);

  // Sound effects on state transitions
  useEffect(() => {
    sounds.muted = muted;
  }, [muted]);

  // Check HttpOnly Creator Pro session cookie OR read-only ?obsToken=obs_... URL token (never store master keys in localStorage)
  useEffect(() => {
    try {
      localStorage.removeItem('outbidfc_pro_key');
    } catch {
      // Ignore storage errors
    }
    const obsTok = (qs.get('obsToken') ?? '').trim();
    const url = obsTok
      ? `/api/pro/session?obsToken=${encodeURIComponent(obsTok)}`
      : '/api/pro/session';
    let cancelled = false;
    fetch(url, { credentials: 'same-origin' })
      .then((r) => r.json() as Promise<{
        active?: boolean;
        plan?: 'pro' | 'setup';
        channelName?: string;
        accentColor?: string;
        obsToken?: string;
        activeDevices?: number;
        maxDevices?: number;
      }>)
      .then((data) => {
        if (cancelled) return;
        if (data?.active) {
          setProActive(true);
          setProPlan(data.plan ?? 'pro');
          if (typeof data.channelName === 'string') setBrandName(data.channelName);
          if (typeof data.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(data.accentColor)) {
            setBrandAccent(data.accentColor.toLowerCase());
          }
          if (typeof data.obsToken === 'string') setObsToken(data.obsToken);
          if (typeof data.activeDevices === 'number') setActiveDevices(data.activeDevices);
          if (typeof data.maxDevices === 'number') setMaxDevices(data.maxDevices);
        }
      })
      .catch(() => {
        // Keep free mode quietly on transient network error
      });
    return () => {
      cancelled = true;
    };
  }, [qs]);

  const activateProKey = async (replaceOldest = false) => {
    const key = proInput.trim().toUpperCase();
    if (!key) {
      setProError('Enter your Gumroad or Creator Pro license key.');
      return;
    }
    setProSaving(true);
    setProError(null);
    setDeviceLimitHit(false);
    try {
      const res = await fetch('/api/pro/activate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, replaceOldest }),
      });
      const data = (await res.json()) as {
        active?: boolean;
        code?: string;
        plan?: 'pro' | 'setup';
        channelName?: string;
        accentColor?: string;
        obsToken?: string;
        activeDevices?: number;
        maxDevices?: number;
        error?: string;
      };
      if (res.status === 409 && data?.code === 'DEVICE_LIMIT') {
        setDeviceLimitHit(true);
        setActiveDevices(data.activeDevices ?? 3);
        setMaxDevices(data.maxDevices ?? 3);
        setProError(data.error || 'Device limit reached (max 3 active devices).');
        return;
      }
      if (data?.active) {
        setProActive(true);
        setProPlan(data.plan ?? 'pro');
        setBrandName(data.channelName ?? '');
        if (data.accentColor && /^#[0-9a-f]{6}$/i.test(data.accentColor)) {
          setBrandAccent(data.accentColor.toLowerCase());
        }
        if (typeof data.obsToken === 'string') setObsToken(data.obsToken);
        if (typeof data.activeDevices === 'number') setActiveDevices(data.activeDevices);
        if (typeof data.maxDevices === 'number') setMaxDevices(data.maxDevices);
        setProInput('');
        showToast('Creator Pro unlocked on this device! Watermark removed.');
      } else {
        setProError(data?.error || 'Key not found or subscription is inactive.');
      }
    } catch {
      setProError('Could not verify key right now. Please try again.');
    } finally {
      setProSaving(false);
    }
  };

  const handleUnlockPro = (e: React.FormEvent) => {
    e.preventDefault();
    void activateProKey(false);
  };

  const handleSaveProPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setProSaving(true);
    setProError(null);
    try {
      const res = await fetch('/api/pro/preferences', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelName: brandName,
          accentColor: brandAccent,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; channelName?: string; accentColor?: string; error?: string };
      if (!res.ok || !data?.ok) {
        setProError(data?.error || 'Could not save branding preferences.');
      } else {
        if (typeof data.channelName === 'string') setBrandName(data.channelName);
        if (typeof data.accentColor === 'string') setBrandAccent(data.accentColor);
        showToast('Branding saved!');
      }
    } catch {
      setProError('Could not reach server to save branding.');
    } finally {
      setProSaving(false);
    }
  };

  const handleRotateObs = async () => {
    setProSaving(true);
    setProError(null);
    try {
      const res = await fetch('/api/pro/rotate-obs', {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = (await res.json()) as { ok?: boolean; obsToken?: string; error?: string };
      if (res.ok && data?.ok && data.obsToken) {
        setObsToken(data.obsToken);
        showToast('OBS link rotated — old OBS URLs invalidated.');
      } else {
        setProError(data?.error || 'Could not rotate OBS link.');
      }
    } catch {
      setProError('Could not rotate OBS link right now.');
    } finally {
      setProSaving(false);
    }
  };

  const handleRemovePro = async () => {
    try {
      await fetch('/api/pro/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // Ignore transient error
    }
    setObsToken('');
    setProActive(false);
    setProPlan(null);
    setActiveDevices(0);
    setDeviceLimitHit(false);
    setBrandAccent('#10b981');
    setProError(null);
    showToast('Signed out of Creator Pro on this device.');
  };

  const copyCleanObsUrl = () => {
    if (!obsToken) return;
    const url = `${window.location.origin}/room/${roomCode}?obs=1&obsToken=${encodeURIComponent(obsToken)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedObs(true);
    setTimeout(() => setCopiedObs(false), 1800);
  };

  useEffect(() => {
    if (!room) return;
    if (room.phase !== prevPhaseRef.current) {
      if (room.phase === 'reveal' && room.activeLot?.stolenById) sounds.steal();
      else if (room.phase === 'reveal') sounds.sold();
      else if (room.phase === 'event') sounds.chaos();
      prevPhaseRef.current = room.phase;
    }
    const currBid = room.activeLot?.currentBid ?? 0;
    if (room.phase === 'bidding' && currBid > prevBidRef.current && room.activeLot?.highestBidderId) {
      sounds.bid();
    }
    prevBidRef.current = currBid;
  }, [room]);

  useEffect(() => {
    if (!room?.phaseEndsAt || room.phase !== 'bidding') return;
    const sec = Math.ceil((room.phaseEndsAt - (nowMs + serverOffsetRef.current)) / 1000);
    if (sec <= 3 && sec >= 1 && sec !== prevSecRef.current) {
      sounds.tick();
      prevSecRef.current = sec;
    }
  }, [nowMs, room?.phaseEndsAt, room?.phase]);

  // Immediate WebSocket connect + fast reconnect (no blocking serial /state waterfall)
  useEffect(() => {
    if (initialNotFound) return;
    let closedByUnmount = false;
    let checked404 = false;
    let retryTimer: number | null = null;

    const connect = () => {
      if (closedByUnmount) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/api/rooms/${roomCode}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        const savedRaw = localStorage.getItem(authKey);
        if (qs.get('obs') === '1') {
          ws.send(JSON.stringify({ type: 'join', name: 'OBS View', spectate: true }));
          return;
        }
        if (savedRaw) {
          try {
            const auth = JSON.parse(savedRaw) as StoredAuth;
            ws.send(
              JSON.stringify({
                type: 'join',
                name: auth.name,
                managerId: auth.managerId,
                token: auth.token,
              }),
            );
            return;
          } catch {
            // Fall through
          }
        }
        const qsName = qs.get('name');
        if (qsName) {
          ws.send(JSON.stringify({ type: 'join', name: qsName }));
        } else {
          setNeedsJoinPrompt(true);
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as ServerWsMessage;
          if (msg.type === 'welcome') {
            if (typeof msg.state.serverTime === 'number') {
              serverOffsetRef.current = msg.state.serverTime - Date.now();
            }
            setRoom(msg.state);
            setMyId(msg.managerId);
            setIsSpectator(msg.isSpectator);
            try {
              sessionStorage.removeItem(`outbidfc_room_cache_${roomCode}`);
            } catch {
              // Ignore
            }
            if (msg.managerId && msg.token) {
              setNeedsJoinPrompt(false);
              const existing = msg.state.managers.find((m) => m.id === msg.managerId);
              localStorage.setItem(
                authKey,
                JSON.stringify({
                  managerId: msg.managerId,
                  token: msg.token,
                  name: existing?.name ?? joinName ?? 'Manager',
                }),
              );
            }
          } else if (msg.type === 'state') {
            if (typeof msg.state.serverTime === 'number') {
              serverOffsetRef.current = msg.state.serverTime - Date.now();
            }
            setRoom(msg.state);
          } else if (msg.type === 'error') {
            showToast(msg.message);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (closedByUnmount) return;
        if (!roomRef.current && !checked404) {
          checked404 = true;
          fetch(`/api/rooms/${roomCode}/state`)
            .then((res) => {
              if (closedByUnmount) return;
              if (res.status === 404) {
                setNotFound(true);
                return;
              }
              retryTimer = window.setTimeout(connect, 650);
            })
            .catch(() => {
              if (!closedByUnmount) retryTimer = window.setTimeout(connect, 650);
            });
          return;
        }
        retryTimer = window.setTimeout(connect, 650);
      };
    };

    const triggerImmediateReconnect = () => {
      if (closedByUnmount) return;
      const ws = wsRef.current;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
      }
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      connect();
    };
    reconnectNowRef.current = triggerImmediateReconnect;

    const handleOnline = () => triggerImmediateReconnect();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') triggerImmediateReconnect();
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    connect();

    return () => {
      closedByUnmount = true;
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (retryTimer) clearTimeout(retryTimer);
      wsRef.current?.close();
    };
  }, [roomCode, authKey, qs, showToast, initialNotFound]);

  const me = useMemo(
    () => room?.managers.find((m) => m.id === myId) ?? null,
    [room, myId],
  );
  const rivals = useMemo(
    () => room?.managers.filter((m) => m.id !== myId) ?? [],
    [room, myId],
  );
  const isHost = Boolean(me?.isHost);

  const totalPhaseMs =
    room?.phase === 'steal'
      ? 6500
      : room?.phase === 'event'
        ? 3600
        : room?.phase === 'reveal'
          ? 3200
          : (room?.config.bidTimerSec ?? 12) * 1000;
  const serverNow = nowMs + serverOffsetRef.current;
  const rawLeftMs = room?.phaseEndsAt ? Math.max(0, room.phaseEndsAt - serverNow) : 0;
  const timeLeftMs = Math.min(totalPhaseMs, rawLeftMs);
  const timerPct = Math.min(100, Math.max(0, (timeLeftMs / Math.max(1, totalPhaseMs)) * 100));
  const timerColor = timerPct > 45 ? '#10b981' : timerPct > 22 ? '#f59e0b' : '#f43f5e';

  const copyInvite = () => {
    const url = `${window.location.origin}/room/${roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const copySummary = () => {
    if (!room?.summary) return;
    const lines = [
      `OutbidFC Auction Summary — Room ${room.code}`,
      `Champion: ${room.summary.championName}`,
      ...room.summary.standings.map(
        (s, idx) =>
          `#${idx + 1} ${s.name}: ${s.points} pts | ${s.avgOvr} OVR | ${s.wins}W-${s.draws}D-${s.losses}L | Left ${formatMoney(s.budgetLeft)}`,
      ),
      `${window.location.origin}/${room.config.mode}`,
    ];
    navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
    showToast('Summary copied to clipboard!');
  };

  if (notFound) {
    return (
      <div className="room-loading" style={{ padding: 24, textAlign: 'center' }}>
        <span className="pill pill-rose">Room Not Found</span>
        <h1 style={{ fontSize: 'clamp(1.7rem, 4vw, 2.3rem)', margin: '6px 0 0' }}>
          Room {roomCode} Doesn&apos;t Exist
        </h1>
        <p style={{ maxWidth: 420, margin: 0, color: 'var(--text-muted)' }}>
          Double-check the 6-character code or launch a brand-new FC Mobile or EA FC 27 auction room below.
        </p>
        <div className="cta-row" style={{ justifyContent: 'center', marginTop: 8 }}>
          <a href="/fc-mobile" className="btn btn-primary btn-md">New FC Mobile Room</a>
          <a href="/fc-27" className="btn btn-secondary btn-md">New EA FC 27 Room</a>
          <a href="/" className="btn btn-ghost btn-md">Home</a>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="room-loading">
        <div className="spinner" />
        <p>Connecting to room <strong>{roomCode}</strong>…</p>
      </div>
    );
  }

  const activeLot = room.activeLot;
  const minNextBid = activeLot
    ? activeLot.highestBidderId === null
      ? activeLot.openingBid
      : activeLot.currentBid + room.config.bidIncrement
    : 0;
  const myMaxBid = me
    ? computeMaxBid(me.budget, me.squad, room.config.formation, room.config.minReservePerSlot)
    : 0;
  const mySlotFit = useMemo(() => {
    if (!me || !activeLot) return null;
    return evaluateSlotFit(me.squad, room.config.formation, activeLot.card);
  }, [me, activeLot, room?.config.formation]);
  const canBidSlot = Boolean(mySlotFit?.canFit);
  const canSteal = Boolean(
    me &&
      activeLot &&
      room.phase === 'steal' &&
      me.stealTokens > 0 &&
      me.transferBanLots === 0 &&
      activeLot.originalWinnerId !== me.id &&
      (activeLot.stealPrice ?? 9999) <= myMaxBid &&
      canBidSlot,
  );

  const revealedBaseValue =
    activeLot && activeLot.revealed && 'baseValue' in activeLot.card
      ? (activeLot.card as PlayerCard).baseValue
      : null;
  const liveDeal =
    revealedBaseValue !== null && activeLot
      ? getDealRating(activeLot.currentBid, revealedBaseValue)
      : null;

  const rootStyle =
    proActive && brandAccent && brandAccent !== '#10b981'
      ? ({ '--emerald': brandAccent, '--emerald-bright': brandAccent } as React.CSSProperties)
      : undefined;

  return (
    <div className={obsMode ? 'obs-mode' : ''} style={rootStyle}>
      {/* Top Broadcast Bar */}
      <header className="room-topbar">
        <div className="room-topbar-left">
          <a href="/" className="brand-text obs-hide" style={{ fontSize: '1.05rem' }}>
            Outbid<span className="brand-accent">FC</span>
          </a>
          <span className={`pill ${room.config.mode === 'fc-mobile' ? 'pill-cyan' : 'pill-amber'}`}>
            {room.config.mode === 'fc-mobile' ? 'FC Mobile' : 'EA FC 27'}
          </span>
          <span className="tabular hide-mobile" style={{ fontSize: '0.88rem', fontWeight: 700 }}>
            {room.config.poolName}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm tabular obs-hide"
            onClick={copyInvite}
            style={{ padding: '4px 10px' }}
          >
            {copied ? '✓ Copied' : room.code}
          </button>
          <span style={{ fontSize: '0.78rem', color: connected ? '#34d399' : '#fbbf24' }}>
            {connected ? '● Live' : '● Sync…'}
          </span>
        </div>

        <div className="room-topbar-right">
          <span className="mono-muted">
            Lot {room.lotIndex}/{room.totalDeck}
          </span>
          {room.inAcceleratedRound && (
            <span className="pill pill-amber" style={{ padding: '3px 8px', fontSize: '0.64rem' }}>
              ⚡ Accelerated
            </span>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm obs-hide"
            onClick={() => setMuted((m) => !m)}
            style={{ padding: '5px 9px' }}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            className={`btn btn-sm hide-mobile ${obsMode ? 'btn-amber' : 'btn-secondary'}`}
            onClick={() => setObsMode((o) => !o)}
            style={{ padding: '5px 10px' }}
          >
            {obsMode ? 'Exit OBS Mode' : 'OBS Clean'}
          </button>
          <button
            type="button"
            className={`btn btn-sm obs-hide ${proActive ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setProError(null);
              setProModalOpen(true);
            }}
            style={{ padding: '5px 10px' }}
          >
            {proActive ? '★ Brand' : 'Brand'}
          </button>
          {isHost && room.phase !== 'lobby' && room.phase !== 'finished' && (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm obs-hide"
                onClick={() => sendMsg({ type: 'pauseToggle' })}
                style={{ padding: '5px 10px' }}
              >
                {room.phase === 'paused' ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm obs-hide"
                onClick={() => sendMsg({ type: 'finishEarly' })}
                style={{ padding: '5px 10px' }}
              >
                Finish
              </button>
            </>
          )}
        </div>
      </header>

      {/* Accessible Reconnect Banner when offline/reconnecting */}
      {!connected && !obsMode && room && (
        <div
          role="status"
          aria-live="polite"
          className="reconnect-banner"
        >
          <span>Reconnecting to live room…</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => reconnectNowRef.current()}
          >
            Retry now
          </button>
        </div>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 72,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 60,
            background: '#1e293b',
            border: '1px solid rgba(255,255,255,0.2)',
            padding: '10px 18px',
            borderRadius: 12,
            fontSize: '0.88rem',
            fontWeight: 600,
            boxShadow: '0 12px 32px rgba(0,0,0,0.6)',
          }}
        >
          {toast}
        </div>
      )}

      {/* Join Modal for New Visitors */}
      {needsJoinPrompt && !isSpectator && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 70,
            background: 'rgba(5,7,11,0.88)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div className="surface-card" style={{ width: '100%', maxWidth: 400 }}>
            <h2 style={{ fontSize: '1.35rem', marginBottom: 6 }}>Join Room {roomCode}</h2>
            <p className="card-desc" style={{ marginBottom: 16 }}>
              {room.phase === 'lobby'
                ? 'Pick a manager name to bid, or watch as a spectator.'
                : 'Auction is already live — join as a spectator to watch!'}
            </p>
            <input
              className="input"
              placeholder="Your nickname"
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
              maxLength={22}
              style={{ marginBottom: 12 }}
            />
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {room.phase === 'lobby' && (
                <button
                  type="button"
                  className="btn btn-primary btn-md"
                  style={{ flex: '1 1 150px' }}
                  onClick={() => {
                    sendMsg({ type: 'join', name: joinName.trim() || 'Manager' });
                    setNeedsJoinPrompt(false);
                  }}
                >
                  Join as Manager
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-md"
                style={{ flex: '1 1 130px' }}
                onClick={() => {
                  sendMsg({ type: 'join', name: joinName.trim() || 'Spectator', spectate: true });
                  setNeedsJoinPrompt(false);
                }}
              >
                Watch / OBS
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile View Switcher */}
      <div className="obs-hide mobile-tabs-bar" id="mobile-tabs">
        <button
          type="button"
          className={`btn btn-sm ${mobileTab === 'stage' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setMobileTab('stage')}
        >
          Stage
        </button>
        <button
          type="button"
          className={`btn btn-sm ${mobileTab === 'pitch' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setMobileTab('pitch')}
        >
          My Pitch ({me?.squad.length ?? 0}/11)
        </button>
        <button
          type="button"
          className={`btn btn-sm ${mobileTab === 'rivals' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setMobileTab('rivals')}
        >
          Rivals ({rivals.length})
        </button>
      </div>

      {/* Main 3-Column Broadcast Arena */}
      <main id="main-content" tabIndex={-1} className="room-arena" data-mobile-tab={mobileTab}>
        {/* Left Sidebar: My Pitch + Quick Rules */}
        <aside className="arena-panel arena-left">
          {me ? (
            <PitchBoard
              manager={me}
              formation={room.config.formation}
              highlight
              onSwapSlots={(fromSlot, toSlot) =>
                sendMsg({ type: 'swapSlots', fromSlot, toSlot })
              }
            />
          ) : room.managers[0] ? (
            <PitchBoard manager={room.managers[0]} formation={room.config.formation} />
          ) : null}

          <div
            style={{
              padding: 12,
              borderRadius: 12,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border)',
              fontSize: '0.78rem',
              display: 'grid',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-dim)' }}>Reserve Floor</span>
              <span className="tabular">{formatMoney(room.config.minReservePerSlot)}/slot</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-dim)' }}>Max Safe Bid</span>
              <span className="tabular" style={{ color: '#6ee7b7', fontWeight: 700 }}>
                {me ? formatMoney(myMaxBid) : '—'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-dim)' }}>Mystery / Steals</span>
              <span className="tabular">
                {room.config.mysteryEnabled ? 'ON' : 'OFF'} · {room.config.stealTokens} tok
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-dim)' }}>Chaos Events</span>
              <span className="tabular" style={{ color: room.config.chaos.enabled ? '#fcd34d' : '#cbd5e1' }}>
                {room.config.chaos.enabled ? room.config.chaos.frequency.toUpperCase() : 'OFF'}
              </span>
            </div>
          </div>

          {/* OBS Studio Overlay */}
          <div
            className="obs-hide"
            style={{
              padding: 12,
              borderRadius: 12,
              background: proActive ? 'rgba(16,185,129,0.07)' : 'rgba(245,158,11,0.05)',
              border: proActive ? '1px solid rgba(52,211,153,0.35)' : '1px solid rgba(245,158,11,0.2)',
              fontSize: '0.78rem',
              display: 'grid',
              gap: 8,
            }}
          >
            <strong style={{ color: proActive ? '#6ee7b7' : '#fcd34d' }}>
              {proActive ? '★ Creator Pro Active' : 'OBS Studio Overlay'}
            </strong>
            <input
              className="input"
              placeholder="Channel tag (e.g. YourChannel)"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              style={{ padding: '6px 9px', fontSize: '0.78rem' }}
            />
            {proActive ? (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ flex: '1 1 auto' }}
                  onClick={() => {
                    setProError(null);
                    setProModalOpen(true);
                  }}
                >
                  Customize
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ flex: '1 1 auto' }}
                  onClick={copyCleanObsUrl}
                >
                  {copiedObs ? '✓ Copied' : 'OBS URL'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: '#7dd3fc', padding: '5px 8px' }}
                onClick={() => {
                  setProError(null);
                  setProModalOpen(true);
                }}
              >
                Remove Watermark / Enter Key →
              </button>
            )}
          </div>
        </aside>

        {/* Center Stage */}
        <section className="stage-panel arena-stage">
          {/* Compact Mobile Budget/HUD Strip */}
          {me && !isSpectator && room.phase !== 'lobby' && room.phase !== 'finished' && (
            <div className="mobile-hud-strip obs-hide">
              <div className="mobile-hud-item">
                <span>Budget</span>
                <strong style={{ color: '#6ee7b7' }}>{formatMoney(me.budget)}</strong>
              </div>
              <div className="mobile-hud-item">
                <span>Max Bid</span>
                <strong>{formatMoney(myMaxBid)}</strong>
              </div>
              <div className="mobile-hud-item">
                <span>Squad</span>
                <strong>{me.squad.length}/11</strong>
              </div>
              <div className="mobile-hud-item">
                <span>Steals</span>
                <strong style={{ color: me.stealTokens > 0 ? '#fda4af' : '#cbd5e1' }}>
                  {me.stealTokens}
                </strong>
              </div>
            </div>
          )}
          {/* Dramatic Chaos Event Overlay */}
          {room.phase === 'event' && room.activeEvent && (
            <div className="chaos-banner">
              <span className="pill pill-amber" style={{ marginBottom: 14 }}>
                UNEXPECTED EVENT
              </span>
              <h2
                style={{
                  fontSize: 'clamp(1.9rem, 4vw, 2.8rem)',
                  color: '#fde68a',
                  marginBottom: 10,
                }}
              >
                {room.activeEvent.title}
              </h2>
              <p style={{ maxWidth: 460, color: '#cbd5e1', fontSize: '1.06rem', margin: '0 0 20px' }}>
                {room.activeEvent.description}
              </p>
              <div className="timer-track" style={{ maxWidth: 320 }}>
                <div
                  className="timer-fill"
                  style={{ width: `${timerPct}%`, background: '#f59e0b' }}
                />
              </div>
            </div>
          )}

          {/* LOBBY VIEW */}
          {room.phase === 'lobby' && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                justifyContent: 'center',
                flex: 1,
                gap: 20,
                padding: '20px 10px',
              }}
            >
              <span className="pill pill-emerald">Waiting in Lobby</span>
              <h1 style={{ fontSize: 'clamp(1.8rem, 3.5vw, 2.6rem)' }}>
                Room <span className="text-gradient tabular">{room.code}</span>
              </h1>
              <p style={{ color: 'var(--text-muted)', maxWidth: 480, margin: 0 }}>
                Share the code or invite URL with friends. {room.managers.length} manager{room.managers.length === 1 ? '' : 's'} ready
                ({room.config.botCount === 0
                  ? 'Friends only · 0 AI bots'
                  : `${room.config.botCount} AI bot${room.config.botCount === 1 ? '' : 's'}`}).
              </p>

              <div className="lobby-summary-bar" style={{ maxWidth: 640, width: '100%', justifyContent: 'center' }}>
                <span className="lobby-summary-dot" />
                <span>
                  {room.config.formation} · {formatMoney(room.config.startingBudget)} budget · {room.config.bidTimerSec}s timer · {room.config.stealTokens} steal{room.config.stealTokens === 1 ? '' : 's'} · {room.config.mysteryEnabled ? 'Mystery ON' : 'Mystery OFF'} · {room.config.chaos.enabled ? `${room.config.chaos.frequency.toUpperCase()} chaos` : 'Chaos OFF'}
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: 10,
                  width: '100%',
                  maxWidth: 640,
                }}
              >
                {room.managers.map((m) => (
                  <div
                    key={m.id}
                    className="surface-card"
                    style={{
                      padding: 12,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 999,
                          background: m.color,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontWeight: 600,
                          fontSize: '0.88rem',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {m.name}
                      </span>
                    </div>
                    <span className="mono-muted" style={{ fontSize: '0.7rem' }}>
                      {m.isHost ? 'HOST' : m.isBot ? 'AI' : 'READY'}
                    </span>
                  </div>
                ))}
              </div>

              {isHost && (
                <div className="room-lobby-bots" role="group" aria-label="AI Bots">
                  <span className="field-label" style={{ marginBottom: 0, marginRight: 4 }}>
                    AI Bots:
                  </span>
                  {(
                    [
                      { count: 0, label: 'Friends Only (0)' },
                      { count: 1, label: '+1 Bot' },
                      { count: 2, label: '+2 Bots' },
                      { count: 3, label: '+3 Bots' },
                    ] as const
                  ).map((opt) => {
                    const active = room.config.botCount === opt.count;
                    return (
                      <button
                        key={opt.count}
                        type="button"
                        aria-pressed={active}
                        className={`btn btn-sm ${
                          active
                            ? opt.count === 0
                              ? 'btn-primary'
                              : 'btn-secondary'
                            : 'btn-ghost'
                        }`}
                        style={
                          active && opt.count > 0
                            ? {
                                borderColor: 'rgba(56, 189, 248, 0.65)',
                                background: 'rgba(56, 189, 248, 0.16)',
                                color: '#bae6fd',
                              }
                            : undefined
                        }
                        onClick={() =>
                          sendMsg({ type: 'updateConfig', patch: { botCount: opt.count } })
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="btn btn-secondary btn-lg" onClick={copyInvite}>
                  {copied ? '✓ Invite Link Copied' : 'Copy Invite Link'}
                </button>
                {isHost && (
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    disabled={room.managers.length < 2}
                    onClick={() => sendMsg({ type: 'startAuction' })}
                  >
                    Start Live Auction →
                  </button>
                )}
              </div>

              {isHost && room.managers.length < 2 && (
                <p className="bot-helper-note" style={{ marginTop: -8 }}>
                  Waiting for at least 1 friend to join — or tap +1 Bot above to start solo.
                </p>
              )}
            </div>
          )}

          {/* LIVE BIDDING / STEAL / REVEAL / PAUSED */}
          {activeLot && room.phase !== 'lobby' && room.phase !== 'finished' && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span
                    className={`pill ${
                      room.phase === 'steal'
                        ? 'pill-rose'
                        : room.phase === 'reveal'
                          ? 'pill-amber'
                          : room.phase === 'paused'
                            ? 'pill-cyan'
                            : 'pill-emerald'
                    }`}
                  >
                    {room.phase === 'steal'
                      ? '⚡ STEAL WINDOW'
                      : room.phase === 'reveal'
                        ? 'HAMMER DOWN'
                        : room.phase === 'paused'
                          ? 'PAUSED'
                          : activeLot.isMystery
                            ? 'MYSTERY LOT'
                            : 'LIVE BIDDING'}
                  </span>
                  <span className="num-display" style={{ fontSize: '1.75rem', fontWeight: 800, color: timerColor, lineHeight: 1 }}>
                    {room.phase === 'paused' ? '⏸' : `${(timeLeftMs / 1000).toFixed(1)}s`}
                  </span>
                </div>
                <div className="timer-track">
                  <div
                    className="timer-fill"
                    style={{ width: `${timerPct}%`, backgroundColor: timerColor }}
                  />
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 16,
                  margin: 'auto 0',
                }}
              >
                <PlayerCardView
                  card={activeLot.card}
                  isDoubleValue={activeLot.isDoubleValue}
                  isDiscounted={activeLot.isDiscounted}
                />

                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-dim)' }}>
                    {room.phase === 'steal'
                      ? `Steal Price (+15%)`
                      : activeLot.highestBidderName
                        ? `Highest Bid · ${activeLot.highestBidderName}`
                        : 'Opening Bid'}
                  </div>
                  <div
                    className="num-display"
                    style={{
                      fontSize: 'clamp(2.8rem, 6vw, 4rem)',
                      fontWeight: 800,
                      lineHeight: 0.98,
                      color: room.phase === 'steal' ? '#fda4af' : '#f8fafc',
                    }}
                  >
                    {formatMoney(
                      room.phase === 'steal' && activeLot.stealPrice
                        ? activeLot.stealPrice
                        : activeLot.currentBid,
                    )}
                  </div>
                  <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    {activeLot.statusText}
                  </div>

                  {activeLot && me && !isSpectator && mySlotFit && room.phase === 'bidding' && (
                    <div
                      className={`fit-badge ${
                        !mySlotFit.canFit
                          ? 'fit-badge-full'
                          : mySlotFit.fitType === 'exact' || mySlotFit.fitType === 'natural'
                            ? 'fit-badge-good'
                            : mySlotFit.fitType === 'secondary'
                              ? 'fit-badge-mid'
                              : 'fit-badge-oop'
                      }`}
                    >
                      {!mySlotFit.canFit
                        ? activeLot.card.posGroup === 'GK'
                          ? 'GK Slot Filled'
                          : 'XI Full'
                        : activeLot.isMystery && !activeLot.revealed
                          ? `Fits ${activeLot.card.posGroup} Slot`
                          : mySlotFit.fitType === 'exact'
                            ? `✓ Exact Fit: ${mySlotFit.targetSlotLabel}`
                            : mySlotFit.fitType === 'natural'
                              ? `✓ Natural Fit: ${mySlotFit.targetSlotLabel}`
                              : mySlotFit.fitType === 'secondary'
                                ? `~ Secondary Fit: ${mySlotFit.targetSlotLabel}`
                                : `⚠ Out of Position (${mySlotFit.targetSlotLabel})`}
                    </div>
                  )}

                  {liveDeal && revealedBaseValue !== null && (
                    <div
                      style={{
                        marginTop: 8,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '4px 12px',
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.06)',
                        fontSize: '0.76rem',
                        fontFamily: 'var(--font-sans)',
                        fontVariantNumeric: 'tabular-nums',
                        fontWeight: 600,
                      }}
                    >
                      <span>Est. {formatMoney(revealedBaseValue)}</span>
                      <span>·</span>
                      <span
                        style={{
                          fontWeight: 700,
                          color:
                            liveDeal === 'STEAL' || liveDeal === 'GREAT'
                              ? '#34d399'
                              : liveDeal === 'FAIR'
                                ? '#7dd3fc'
                                : '#fda4af',
                        }}
                      >
                        {getDealLabel(liveDeal)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Controls */}
              <div className="obs-hide" style={{ display: 'grid', gap: 10 }}>
                {room.phase === 'steal' && (
                  <button
                    type="button"
                    className="btn btn-steal btn-lg btn-block"
                    disabled={!canSteal}
                    onClick={() => sendMsg({ type: 'steal' })}
                  >
                    {canSteal
                      ? `⚡ STEAL NOW for ${formatMoney(activeLot.stealPrice ?? 0)} (${me?.stealTokens} left)`
                      : me?.id === activeLot.originalWinnerId
                        ? 'Defending your win…'
                        : 'Cannot steal this lot'}
                  </button>
                )}

                {room.phase === 'bidding' && me && !isSpectator && (
                  <>
                    {me.transferBanLots > 0 ? (
                      <div
                        style={{
                          textAlign: 'center',
                          padding: 12,
                          borderRadius: 12,
                          background: 'rgba(244,63,94,0.14)',
                          border: '1px solid rgba(244,63,94,0.35)',
                          color: '#fda4af',
                          fontWeight: 700,
                        }}
                      >
                        🚫 TRANSFER BANNED ({me.transferBanLots} lot(s) remaining)
                      </div>
                    ) : activeLot.highestBidderId === me.id ? (
                      <div
                        style={{
                          textAlign: 'center',
                          padding: '13px 16px',
                          borderRadius: 12,
                          background: 'rgba(16,185,129,0.14)',
                          border: '1px solid rgba(16,185,129,0.45)',
                          color: '#6ee7b7',
                          fontWeight: 700,
                          fontSize: '0.96rem',
                        }}
                      >
                        ✓ You lead at {formatMoney(activeLot.currentBid)} — waiting for rivals…
                      </div>
                    ) : !canBidSlot ? (
                      <div
                        style={{
                          textAlign: 'center',
                          padding: '12px 16px',
                          borderRadius: 12,
                          background: 'rgba(255,255,255,0.05)',
                          border: '1px solid var(--border)',
                          color: 'var(--text-muted)',
                          fontWeight: 600,
                          fontSize: '0.9rem',
                        }}
                      >
                        {activeLot.card.posGroup === 'GK'
                          ? 'Your GK slot is already filled.'
                          : 'Your starting XI is already full.'}
                      </div>
                    ) : (
                      <div className="bid-actions-grid">
                        <button
                          type="button"
                          className="btn btn-primary btn-md tabular"
                          disabled={!canBidSlot || minNextBid > myMaxBid}
                          onClick={() => sendMsg({ type: 'bid', amount: minNextBid })}
                        >
                          {formatMoney(minNextBid)}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-md tabular"
                          disabled={!canBidSlot || minNextBid + room.config.bidIncrement > myMaxBid}
                          onClick={() =>
                            sendMsg({ type: 'bid', amount: minNextBid + room.config.bidIncrement })
                          }
                        >
                          +{room.config.bidIncrement}M
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-md tabular"
                          disabled={!canBidSlot || minNextBid + room.config.bidIncrement * 2 > myMaxBid}
                          onClick={() =>
                            sendMsg({
                              type: 'bid',
                              amount: minNextBid + room.config.bidIncrement * 2,
                            })
                          }
                        >
                          +{room.config.bidIncrement * 2}M
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-md"
                          disabled={activeLot.highestBidderId === me.id}
                          onClick={() => sendMsg({ type: 'pass' })}
                        >
                          Pass
                        </button>
                      </div>
                    )}
                  </>
                )}

                {isHost && (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => sendMsg({ type: 'skipLot' })}
                      style={{ fontSize: '0.76rem' }}
                    >
                      Host: Advance / Skip Lot »
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* FINISHED SUMMARY & TOURNAMENT SIM */}
          {room.phase === 'finished' && room.summary && (
            <div style={{ display: 'grid', gap: 18 }}>
              <div style={{ textAlign: 'center', padding: '12px 0' }}>
                <span className="pill pill-amber">🏆 Tournament Complete</span>
                <h2 style={{ fontSize: 'clamp(1.8rem, 3.6vw, 2.6rem)', marginTop: 10 }}>
                  Champion: <span className="text-gradient-gold">{room.summary.championName}</span>
                </h2>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                {room.summary.bestBargain && (
                  <div className="surface-card" style={{ padding: 14, borderColor: 'rgba(16,185,129,0.4)' }}>
                    <div className="pill pill-emerald" style={{ marginBottom: 6 }}>Best Bargain</div>
                    <div style={{ fontWeight: 700 }}>{room.summary.bestBargain.playerName}</div>
                    <div className="mono-muted">
                      {room.summary.bestBargain.managerName} paid {formatMoney(room.summary.bestBargain.paid)} (est. {formatMoney(room.summary.bestBargain.baseValue)})
                    </div>
                  </div>
                )}
                {room.summary.biggestOverpay && (
                  <div className="surface-card" style={{ padding: 14, borderColor: 'rgba(244,63,94,0.4)' }}>
                    <div className="pill pill-rose" style={{ marginBottom: 6 }}>Biggest Overpay</div>
                    <div style={{ fontWeight: 700 }}>{room.summary.biggestOverpay.playerName}</div>
                    <div className="mono-muted">
                      {room.summary.biggestOverpay.managerName} paid {formatMoney(room.summary.biggestOverpay.paid)} (est. {formatMoney(room.summary.biggestOverpay.baseValue)})
                    </div>
                  </div>
                )}
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                  <thead>
                    <tr style={{ color: 'var(--text-dim)', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                      <th style={{ padding: '8px 6px' }}>#</th>
                      <th style={{ padding: '8px 6px' }}>Manager</th>
                      <th style={{ padding: '8px 6px' }}>XI</th>
                      <th style={{ padding: '8px 6px' }}>Avg OVR</th>
                      <th style={{ padding: '8px 6px' }}>W-D-L</th>
                      <th style={{ padding: '8px 6px' }}>Pts</th>
                      <th style={{ padding: '8px 6px' }}>Left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {room.summary.standings.map((s, idx) => {
                      const activeRow =
                        (selectedSummaryMgrId ?? room.summary?.championId) === s.managerId;
                      return (
                        <tr
                          key={s.managerId}
                          onClick={() => setSelectedSummaryMgrId(s.managerId)}
                          style={{
                            borderBottom: '1px solid var(--border)',
                            cursor: 'pointer',
                            background: activeRow ? 'rgba(16,185,129,0.08)' : 'transparent',
                          }}
                        >
                          <td className="tabular" style={{ padding: '10px 6px', fontWeight: 700 }}>{idx + 1}</td>
                          <td style={{ padding: '10px 6px', fontWeight: 600 }}>
                            <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 999, background: s.color, marginRight: 8 }} />
                            {s.name}
                          </td>
                          <td className="tabular" style={{ padding: '10px 6px' }}>{s.squadCount}/11</td>
                          <td className="tabular" style={{ padding: '10px 6px' }}>{s.avgOvr}</td>
                          <td className="tabular" style={{ padding: '10px 6px' }}>{s.wins}-{s.draws}-{s.losses}</td>
                          <td className="tabular" style={{ padding: '10px 6px', fontWeight: 700, color: '#34d399' }}>{s.points}</td>
                          <td className="tabular" style={{ padding: '10px 6px' }}>{formatMoney(s.budgetLeft)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {room.summary.matches.length > 0 && (
                <div>
                  <div className="field-label" style={{ marginBottom: 8 }}>Simulated League Results</div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {room.summary.matches.map((mt, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '8px 12px',
                          borderRadius: 10,
                          background: 'rgba(255,255,255,0.04)',
                          border: '1px solid var(--border)',
                          fontSize: '0.82rem',
                        }}
                      >
                        <span style={{ fontWeight: mt.winnerId === mt.homeId ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {mt.homeName}
                        </span>
                        <span className="num-display" style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fcd34d', flexShrink: 0 }}>
                          {mt.homeGoals} – {mt.awayGoals}
                        </span>
                        <span style={{ fontWeight: mt.winnerId === mt.awayId ? 700 : 500, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {mt.awayName}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(() => {
                const targetId = selectedSummaryMgrId ?? room.summary?.championId;
                const inspected = room.managers.find((m) => m.id === targetId);
                if (!inspected) return null;
                return (
                  <div className="surface-card" style={{ padding: 14 }}>
                    <div className="field-label" style={{ marginBottom: 10 }}>
                      Inspecting Final Squad — {inspected.name} (tap any standings row to switch)
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                        gap: 14,
                        alignItems: 'start',
                      }}
                    >
                      <div style={{ maxWidth: 280, width: '100%', margin: '0 auto' }}>
                        <PitchBoard manager={inspected} formation={room.config.formation} highlight />
                      </div>
                      <div style={{ display: 'grid', gap: 6 }}>
                        {inspected.squad.length === 0 ? (
                          <div className="mono-muted">No players drafted.</div>
                        ) : (
                          inspected.squad.map((p) => (
                            <div
                              key={p.lotNumber}
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '4px 8px',
                                padding: '6px 10px',
                                borderRadius: 8,
                                background: 'rgba(255,255,255,0.03)',
                                border: '1px solid var(--border)',
                                fontSize: '0.8rem',
                              }}
                            >
                              <span>
                                <strong className="num-display" style={{ fontSize: '0.96rem', marginRight: 6 }}>
                                  {p.card.ovr}
                                </strong>
                                {p.card.name} <span className="mono-muted">({p.slotLabel})</span>
                                {p.isDoubleValue && (
                                  <span className="pill pill-amber" style={{ marginLeft: 6, fontSize: '0.6rem', padding: '1px 5px' }}>
                                    2×
                                  </span>
                                )}
                                {p.stolen && (
                                  <span className="pill pill-rose" style={{ marginLeft: 6, fontSize: '0.6rem', padding: '1px 5px' }}>
                                    STOLEN
                                  </span>
                                )}
                              </span>
                              <span className="tabular" style={{ fontWeight: 700, color: '#6ee7b7' }}>
                                {formatMoney(p.paid)}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="btn btn-primary btn-md" onClick={copySummary}>
                  Copy Shareable Summary
                </button>
                {isHost && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-md"
                    onClick={() => sendMsg({ type: 'restart' })}
                  >
                    Play Another Round
                  </button>
                )}
                <a href={`/${room.config.mode}`} className="btn btn-ghost btn-md">
                  New Room
                </a>
              </div>
            </div>
          )}
        </section>

        {/* Right Sidebar: Rivals + Live Feed */}
        <aside className="arena-panel arena-right">
          <div>
            <div className="field-label" style={{ marginBottom: 8 }}>
              Managers ({room.managers.length})
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              {room.managers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedRivalId(m.id === selectedRivalId ? null : m.id)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    background:
                      activeLot?.highestBidderId === m.id
                        ? 'rgba(16,185,129,0.12)'
                        : 'rgba(255,255,255,0.03)',
                    border:
                      activeLot?.highestBidderId === m.id
                        ? '1px solid rgba(16,185,129,0.45)'
                        : '1px solid var(--border)',
                    borderRadius: 10,
                    padding: '8px 10px',
                    color: 'var(--text)',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 999, background: m.color }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</span>
                      {m.transferBanLots > 0 && <span style={{ color: '#fda4af', fontSize: '0.66rem' }}>BAN</span>}
                    </div>
                    <div className="mono-muted" style={{ fontSize: '0.7rem' }}>
                      {m.squad.length}/11 · {m.stealTokens} steal{m.stealTokens === 1 ? '' : 's'}
                    </div>
                  </div>
                  <span className="tabular" style={{ fontWeight: 700, fontSize: '0.85rem', color: '#6ee7b7' }}>
                    {formatMoney(m.budget)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {selectedRivalId && (() => {
            const target = room.managers.find((m) => m.id === selectedRivalId);
            return target ? <PitchBoard manager={target} formation={room.config.formation} /> : null;
          })()}

          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 160 }}>
            <div className="field-label" style={{ marginBottom: 6 }}>Live Activity Feed</div>
            <div
              style={{
                flex: 1,
                maxHeight: 290,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                paddingRight: 4,
              }}
            >
              {room.feed.map((f) => (
                <div
                  key={f.id}
                  style={{
                    fontSize: '0.78rem',
                    padding: '6px 8px',
                    borderRadius: 8,
                    background:
                      f.kind === 'steal'
                        ? 'rgba(244,63,94,0.14)'
                        : f.kind === 'event'
                          ? 'rgba(245,158,11,0.14)'
                          : f.kind === 'sold'
                            ? 'rgba(16,185,129,0.1)'
                            : 'rgba(255,255,255,0.03)',
                    color:
                      f.kind === 'steal'
                        ? '#fda4af'
                        : f.kind === 'event'
                          ? '#fde68a'
                          : f.kind === 'sold'
                            ? '#6ee7b7'
                            : '#cbd5e1',
                  }}
                >
                  {f.text}
                </div>
              ))}
            </div>

            <form
              className="obs-hide"
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatInput.trim()) return;
                sendMsg({ type: 'chat', text: chatInput.trim() });
                setChatInput('');
              }}
              style={{ display: 'flex', gap: 6, marginTop: 8 }}
            >
              <input
                className="input"
                placeholder="Quick chat…"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={120}
                style={{ padding: '7px 10px', fontSize: '0.8rem' }}
              />
              <button type="submit" className="btn btn-secondary btn-sm">
                Send
              </button>
            </form>
          </div>
        </aside>
      </main>

      {/* Creator Pro Branding Modal */}
      {proModalOpen && !obsMode && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 75,
            background: 'rgba(5,7,11,0.88)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div className="surface-card" style={{ width: '100%', maxWidth: 440, display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <h2 style={{ fontSize: '1.25rem' }}>
                {proActive ? 'OBS Branding Settings' : 'Creator Pro Unlock'}
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setProModalOpen(false)}
                aria-label="Close branding modal"
              >
                ✕
              </button>
            </div>

            {proActive ? (
              <form onSubmit={handleSaveProPrefs} style={{ display: 'grid', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div className="pill pill-emerald">
                    {proPlan === 'setup' ? 'Custom Event Setup Active' : 'Creator Pro Active'}
                  </div>
                  <span className="mono-muted">
                    {activeDevices}/{maxDevices} devices
                  </span>
                </div>
                <div>
                  <label className="field-label" htmlFor="pro-channel-input" style={{ display: 'block', marginBottom: 6 }}>
                    Custom Channel Name (blank = no watermark)
                  </label>
                  <input
                    id="pro-channel-input"
                    className="input"
                    maxLength={32}
                    placeholder="Leave blank for zero watermark"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                  />
                </div>
                <div>
                  <div className="field-label" style={{ marginBottom: 6 }}>Brand Accent Color</div>
                  <div className="pro-swatch-row">
                    {PRO_ACCENT_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Select accent ${hex}`}
                        className={`pro-swatch ${brandAccent === hex ? 'pro-swatch-active' : ''}`}
                        style={{ background: hex }}
                        onClick={() => setBrandAccent(hex)}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom accent color"
                      className="pro-color-picker"
                      value={brandAccent}
                      onChange={(e) => setBrandAccent(e.target.value)}
                    />
                  </div>
                </div>
                {proError && (
                  <p style={{ margin: 0, color: '#fda4af', fontSize: '0.84rem', fontWeight: 600 }}>{proError}</p>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="submit" className="btn btn-primary btn-md" disabled={proSaving} style={{ flex: '1 1 140px' }}>
                    {proSaving ? 'Saving…' : 'Save Branding'}
                  </button>
                  <button type="button" className="btn btn-secondary btn-md" onClick={copyCleanObsUrl} disabled={!obsToken} style={{ flex: '1 1 140px' }}>
                    {copiedObs ? '✓ Copied OBS URL' : 'Copy Clean OBS URL'}
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={proSaving}
                    onClick={handleRotateObs}
                  >
                    Rotate OBS Link
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={handleRemovePro}
                    style={{ color: '#fda4af' }}
                  >
                    Sign Out Device
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleUnlockPro} style={{ display: 'grid', gap: 12 }}>
                <p className="card-desc" style={{ margin: 0 }}>
                  Paste your Gumroad license key (or Creator Pro key) to activate an encrypted session on this device (max 3 devices per license).
                </p>
                <input
                  className="input"
                  placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX"
                  value={proInput}
                  onChange={(e) => setProInput(e.target.value)}
                  autoComplete="off"
                />
                {proError && (
                  <p style={{ margin: 0, color: '#fda4af', fontSize: '0.84rem', fontWeight: 600 }}>{proError}</p>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="submit" className="btn btn-primary btn-md" disabled={proSaving} style={{ flex: '1 1 130px' }}>
                    {proSaving ? 'Activating…' : 'Unlock'}
                  </button>
                  {deviceLimitHit ? (
                    <button
                      type="button"
                      className="btn btn-amber btn-md"
                      disabled={proSaving}
                      onClick={() => void activateProKey(true)}
                      style={{ flex: '1 1 180px' }}
                    >
                      Reset Other Devices
                    </button>
                  ) : (
                    <a href="/pro" className="btn btn-secondary btn-md" style={{ flex: '1 1 160px' }}>
                      Upgrade — $9/mo
                    </a>
                  )}
                </div>
              </form>
            )}
            <p style={{ margin: 0, textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Need help with your key or OBS setup?{' '}
              <a href="mailto:support@outbidfc.app" style={{ color: '#7dd3fc', textDecoration: 'underline' }}>
                support@outbidfc.app
              </a>
            </p>
          </div>
        </div>
      )}

      {/* OBS Watermark (removed cleanly when Creator Pro is active) */}
      {proActive ? (
        brandName.trim() ? (
          <div className="obs-watermark">{brandName.trim()}</div>
        ) : null
      ) : (
        <div className="obs-watermark">
          {brandName.trim() ? `${brandName.trim()} · OutbidFC` : 'OutbidFC'}
        </div>
      )}
    </div>
  );
};

const rootEl = document.getElementById('room-root');
if (rootEl) {
  const code = rootEl.getAttribute('data-room-code') || 'DEMO';
  createRoot(rootEl).render(<RoomApp roomCode={code} />);
}
