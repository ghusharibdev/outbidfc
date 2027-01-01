import React, { useState } from 'react';
import {
  formatMoney,
  getSlotsForFormation,
  isOutOfPosition,
} from '../../shared/formations';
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
  onSwapSlots?: (fromSlot: number, toSlot: number) => void;
}> = ({ manager, formation, highlight, onSwapSlots }) => {
  const slots = getSlotsForFormation(formation);
  const byIndex = new Map(manager.squad.map((s) => [s.slotIndex, s]));
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);

  const canSwap = Boolean(onSwapSlots && manager.squad.length >= 2);

  const handleSlotClick = (slotIndex: number, isGkSlot: boolean) => {
    if (!canSwap || !onSwapSlots || isGkSlot) return;
    if (selectedSlot === null) {
      if (byIndex.has(slotIndex)) {
        setSelectedSlot(slotIndex);
      }
      return;
    }
    if (selectedSlot === slotIndex) {
      setSelectedSlot(null);
      return;
    }
    onSwapSlots(selectedSlot, slotIndex);
    setSelectedSlot(null);
  };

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
          const isGkSlot = slot.posGroup === 'GK';
          const isSelected = selectedSlot === slot.index;
          const oop = picked ? isOutOfPosition(picked.card.position, slot.label) : false;
          const fill = picked
            ? picked.deal === 'STEAL' || picked.deal === 'GREAT'
              ? '#34d399'
              : picked.deal === 'OVERPAY' || picked.deal === 'MASSIVE_OVERPAY'
                ? '#fb7185'
                : '#38bdf8'
            : 'rgba(15,23,42,0.72)';

          const interactive = canSwap && !isGkSlot && (Boolean(picked) || selectedSlot !== null);

          return (
            <g
              key={slot.index}
              transform={`translate(${slot.x}, ${slot.y})`}
              onClick={() => handleSlotClick(slot.index, isGkSlot)}
              style={{ cursor: interactive ? 'pointer' : 'default' }}
            >
              {isSelected && (
                <circle
                  r={8.6}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.2"
                />
              )}
              {oop && !isSelected && (
                <circle
                  r={8.2}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="0.9"
                  strokeDasharray="2 1.4"
                />
              )}
              <circle
                r={picked ? 6.5 : 5.4}
                fill={fill}
                stroke={isSelected ? '#38bdf8' : picked ? '#f8fafc' : 'rgba(255,255,255,0.32)'}
                strokeWidth={picked ? 0.9 : 0.6}
              />
              {picked && (
                <g transform="translate(0, -8.3)">
                  <rect
                    x="-5.4"
                    y="-2.6"
                    width="10.8"
                    height="4.4"
                    rx="1.6"
                    fill={oop ? '#78350f' : 'rgba(7,10,15,0.88)'}
                    stroke={oop ? '#fbbf24' : 'rgba(255,255,255,0.28)'}
                    strokeWidth="0.4"
                  />
                  <text
                    y="0.9"
                    textAnchor="middle"
                    fontSize="2.9"
                    fontWeight="800"
                    fill={oop ? '#fde68a' : '#e2e8f0'}
                    style={{ fontFamily: 'Plus Jakarta Sans, sans-serif', letterSpacing: '0.02em' }}
                  >
                    {oop ? 'OOP' : slot.label}
                  </text>
                </g>
              )}
              <text
                y="1.9"
                textAnchor="middle"
                fontSize={picked ? '4.7' : '3.8'}
                fontWeight="800"
                fill={picked ? '#04130d' : '#cbd5e1'}
                style={{ fontFamily: 'Barlow Condensed, Outfit, sans-serif', letterSpacing: '0.01em' }}
              >
                {picked ? picked.card.ovr : slot.label}
              </text>
              {picked && (
                <text
                  y="11.2"
                  textAnchor="middle"
                  fontSize="4.1"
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

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '4px 8px',
          marginTop: 5,
          paddingTop: 5,
          borderTop: '1px solid rgba(255,255,255,0.08)',
          fontSize: '0.64rem',
          color: '#94a3b8',
          fontWeight: 600,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span><span style={{ color: '#34d399' }}>●</span> Bargain</span>
          <span><span style={{ color: '#38bdf8' }}>●</span> Fair</span>
          <span><span style={{ color: '#fb7185' }}>●</span> Overpay</span>
        </span>
        {canSwap && (
          <span style={{ color: selectedSlot !== null ? '#7dd3fc' : '#94a3b8' }}>
            {selectedSlot !== null ? 'Tap target slot' : 'Tap 2 to swap'}
          </span>
        )}
      </div>
    </div>
  );
};
