import React from 'react';
import type { PlayerCard, RedactedPlayerCard } from '../../shared/types';

function isRedacted(card: PlayerCard | RedactedPlayerCard): card is RedactedPlayerCard {
  return 'isMystery' in card && card.isMystery === true;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const PlayerCardView: React.FC<{
  card: PlayerCard | RedactedPlayerCard;
  compact?: boolean;
  isDoubleValue?: boolean;
  isDiscounted?: boolean;
}> = ({ card, compact, isDoubleValue, isDiscounted }) => {
  if (isRedacted(card)) {
    return (
      <div className={`fc-card fc-card-mystery ${compact ? 'fc-card-compact' : ''}`}>
        <div className="fc-card-top">
          <div>
            <div className="fc-ovr">??</div>
            <div className="fc-pos">{card.posGroup}</div>
          </div>
          <span className="fc-program">MYSTERY</span>
        </div>
        <div
          className="fc-avatar"
          style={{
            borderColor: 'rgba(16,185,129,0.6)',
            background: 'rgba(16,185,129,0.14)',
            fontSize: '2.4rem',
          }}
        >
          ?
        </div>
        <div>
          <div className="fc-name">Mystery {card.posGroup}</div>
          <div className="fc-meta">Revealed on hammer or steal</div>
        </div>
        <div className="fc-stats">
          <div className="fc-stat"><span>PAC</span><strong>??</strong></div>
          <div className="fc-stat"><span>SHO</span><strong>??</strong></div>
          <div className="fc-stat"><span>PAS</span><strong>??</strong></div>
          <div className="fc-stat"><span>DRI</span><strong>??</strong></div>
          <div className="fc-stat"><span>DEF</span><strong>??</strong></div>
          <div className="fc-stat"><span>PHY</span><strong>??</strong></div>
        </div>
      </div>
    );
  }

  return (
    <div className={`fc-card fc-card-${card.rarity} ${compact ? 'fc-card-compact' : ''}`}>
      <div className="fc-card-top">
        <div>
          <div className="fc-ovr">{card.ovr}</div>
          <div className="fc-pos">{card.position}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
          <span className="fc-program">{card.program}</span>
          {isDoubleValue && (
            <span className="pill pill-amber" style={{ fontSize: '0.6rem', padding: '2px 6px' }}>
              2× LOT
            </span>
          )}
          {isDiscounted && (
            <span className="pill pill-rose" style={{ fontSize: '0.6rem', padding: '2px 6px' }}>
              PRICE CUT
            </span>
          )}
        </div>
      </div>
      <div className="fc-avatar">{initials(card.name)}</div>
      <div>
        <div className="fc-name">{card.name}</div>
        <div className="fc-meta">
          {card.club} · {card.nation}
        </div>
      </div>
      <div className="fc-stats">
        <div className="fc-stat"><span>PAC</span><strong>{card.stats.pac}</strong></div>
        <div className="fc-stat"><span>SHO</span><strong>{card.stats.sho}</strong></div>
        <div className="fc-stat"><span>PAS</span><strong>{card.stats.pas}</strong></div>
        <div className="fc-stat"><span>DRI</span><strong>{card.stats.dri}</strong></div>
        <div className="fc-stat"><span>DEF</span><strong>{card.stats.def}</strong></div>
        <div className="fc-stat"><span>PHY</span><strong>{card.stats.phy}</strong></div>
      </div>
    </div>
  );
};
