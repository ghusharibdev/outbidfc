import React from 'react';
import { getSlotsForFormation, formatMoney } from '../../shared/formations';
import type { FormationKey, ManagerState } from '../../shared/types';

function shortName(full: string): string {
  const parts = full.trim().split(/\s+/);
  const last = parts[parts.length - 1] ?? full;
  return last.length > 9 ? `${last.slice(0, 8)}.` : last;
}

export const PitchBoard: React.FC<{
  manager: ManagerState;
  formation: FormationKey;
  highlight?: boolean;
}> = ({ manager, formation, highlight }) => {
  const slots = getSlotsForFormation(formation);
  const byIndex = new Map(manager.squad.map((s) => [s.slotIndex, s]));

  return (
    <div
      style={{
        borderRadius: 14,
        border: highlight ? `1.5px solid ${manager.color}` : '1px solid rgba(255,255,255,0.08)',
        background: 'linear-gradient(180deg, #0b2319 0%, #071912 100%)',
        padding: 10,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 6,
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: 999,
              background: manager.color,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontWeight: 700,
              fontSize: '0.84rem',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {manager.name}
          </span>
          {manager.isBot && (
            <span style={{ fontSize: '0.64rem', color: '#cbd5e1', fontFamily: 'var(--font-sans)', fontWeight: 700, letterSpacing: '0.04em' }}>
              AI
            </span>
          )}
        </div>
        <span
          className="tabular"
          style={{ fontSize: '0.82rem', fontWeight: 700, color: '#6ee7b7' }}
        >
          {formatMoney(manager.budget)}
        </span>
      </div>

      <svg
        viewBox="0 0 100 140"
        style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 10 }}
        aria-label={`${manager.name} ${formation} squad pitch`}
      >
        <rect x="1" y="1" width="98" height="138" rx="6" fill="#0d2a1f" stroke="rgba(255,255,255,0.16)" strokeWidth="0.9" />
        <line x1="1" y1="70" x2="99" y2="70" stroke="rgba(255,255,255,0.13)" strokeWidth="0.7" />
        <circle cx="50" cy="70" r="13" fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth="0.7" />
        <rect x="24" y="1" width="52" height="18" fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth="0.7" />
        <rect x="24" y="121" width="52" height="18" fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth="0.7" />

        {slots.map((slot) => {
          const picked = byIndex.get(slot.index);
          const fill = picked
            ? picked.deal === 'STEAL' || picked.deal === 'GREAT'
              ? '#34d399'
              : picked.deal === 'OVERPAY' || picked.deal === 'MASSIVE_OVERPAY'
                ? '#fb7185'
                : '#38bdf8'
            : 'rgba(15,23,42,0.72)';

          return (
            <g key={slot.index} transform={`translate(${slot.x}, ${slot.y})`}>
              <circle
                r={picked ? 6.8 : 5.4}
                fill={fill}
                stroke={picked ? '#f8fafc' : 'rgba(255,255,255,0.32)'}
                strokeWidth={picked ? 0.9 : 0.6}
              />
              <text
                y="2.1"
                textAnchor="middle"
                fontSize={picked ? '4.8' : '3.8'}
                fontWeight="700"
                fill={picked ? '#04130d' : '#cbd5e1'}
                style={{ fontFamily: 'Barlow Condensed, Outfit, sans-serif', letterSpacing: '0.01em' }}
              >
                {picked ? picked.card.ovr : slot.label}
              </text>
              {picked && (
                <text
                  y="11.8"
                  textAnchor="middle"
                  fontSize="4.3"
                  fontWeight="700"
                  fill="#f8fafc"
                  style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
                >
                  {shortName(picked.card.name)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.72rem',
          color: '#cbd5e1',
          marginTop: 6,
          fontFamily: 'var(--font-sans)',
          fontVariantNumeric: 'tabular-nums',
          fontWeight: 600,
        }}
      >
        <span>XI: {manager.squad.length}/11</span>
        <span>Steals: {manager.stealTokens}</span>
        {manager.transferBanLots > 0 && (
          <span style={{ color: '#fda4af', fontWeight: 700 }}>BAN {manager.transferBanLots}</span>
        )}
      </div>
    </div>
  );
};
