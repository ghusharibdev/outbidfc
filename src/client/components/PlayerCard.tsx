import React, { useState } from 'react';
import type { PlayerCard, RedactedPlayerCard } from '../../shared/types';

function isRedacted(card: PlayerCard | RedactedPlayerCard): card is RedactedPlayerCard {
  return 'isMystery' in card && card.isMystery === true;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const NATION_SHORT: Record<string, string> = {
  Argentina: 'ARG',
  Belgium: 'BEL',
  Brazil: 'BRA',
  Canada: 'CAN',
  Croatia: 'CRO',
  Denmark: 'DEN',
  Ecuador: 'ECU',
  Egypt: 'EGY',
  England: 'ENG',
  France: 'FRA',
  Georgia: 'GEO',
  Germany: 'GER',
  Hungary: 'HUN',
  Italy: 'ITA',
  Morocco: 'MAR',
  'N. Ireland': 'NIR',
  Netherlands: 'NED',
  Norway: 'NOR',
  Poland: 'POL',
  Portugal: 'POR',
  Slovenia: 'SVN',
  Spain: 'ESP',
  Sweden: 'SWE',
  Switzerland: 'SUI',
  Turkey: 'TUR',
  USSR: 'URS',
  Uruguay: 'URU',
};

function shortClub(club: string): string {
  if (club === 'Icons') return 'ICON';
  return club.length > 10 ? club.slice(0, 9).toUpperCase() : club.toUpperCase();
}

export const PlayerCardView: React.FC<{
  card: PlayerCard | RedactedPlayerCard;
  compact?: boolean;
  isDoubleValue?: boolean;
  isDiscounted?: boolean;
}> = ({ card, compact, isDoubleValue, isDiscounted }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (isRedacted(card)) {
    return (
      <div className={`fc-shield fc-shield-mystery ${compact ? 'fc-shield-compact' : ''}`}>
        <div className="fc-shield-inner">
          <div className="fc-shield-shine" />
          <div className="fc-shield-top-badge">MYSTERY</div>
          <div className="fc-shield-header">
            <div className="fc-shield-meta-col">
              <div className="fc-shield-ovr">??</div>
              <div className="fc-shield-pos">{card.posGroup}</div>
            </div>
            <div className="fc-shield-mystery-orb">?</div>
          </div>
          <div className="fc-shield-lower">
            <div className="fc-shield-name">HIDDEN {card.posGroup}</div>
            <div className="fc-shield-sub">Reveals on hammer or steal</div>
            <div className="fc-shield-divider" />
            <div className="fc-shield-stats-2col">
              <div className="fc-st"><span>??</span><label>PAC</label></div>
              <div className="fc-st"><span>??</span><label>DRI</label></div>
              <div className="fc-st"><span>??</span><label>SHO</label></div>
              <div className="fc-st"><span>??</span><label>DEF</label></div>
              <div className="fc-st"><span>??</span><label>PAS</label></div>
              <div className="fc-st"><span>??</span><label>PHY</label></div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const showImage = Boolean(card.imageUrl && !imgFailed);
  const flagLabel = NATION_SHORT[card.nation] ?? card.nation.slice(0, 3).toUpperCase();

  return (
    <div className={`fc-shield fc-shield-${card.rarity} ${compact ? 'fc-shield-compact' : ''}`}>
      <div className="fc-shield-inner">
        <div className="fc-shield-shine" />

        <div className="fc-shield-top-badge">
          {isDoubleValue ? '2× LOT' : isDiscounted ? 'PRICE CUT' : card.program}
        </div>

        <div className="fc-shield-header">
          <div className="fc-shield-meta-col">
            <div className="fc-shield-ovr">{card.ovr}</div>
            <div className="fc-shield-pos">{card.position}</div>
            <div className="fc-shield-chip" title={card.nation}>
              {flagLabel}
            </div>
            <div className="fc-shield-club">{shortClub(card.club)}</div>
          </div>

          <div className="fc-shield-portrait-wrap">
            {showImage ? (
              <img
                src={card.imageUrl}
                alt={card.name}
                className="fc-shield-portrait"
                loading="eager"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="fc-shield-fallback">{initials(card.name)}</div>
            )}
          </div>
        </div>

        <div className="fc-shield-lower">
          <div className="fc-shield-name">{card.name}</div>
          <div className="fc-shield-divider" />
          <div className="fc-shield-stats-2col">
            <div className="fc-st"><span>{card.stats.pac}</span><label>PAC</label></div>
            <div className="fc-st"><span>{card.stats.dri}</span><label>DRI</label></div>
            <div className="fc-st"><span>{card.stats.sho}</span><label>SHO</label></div>
            <div className="fc-st"><span>{card.stats.def}</span><label>DEF</label></div>
            <div className="fc-st"><span>{card.stats.pas}</span><label>PAS</label></div>
            <div className="fc-st"><span>{card.stats.phy}</span><label>PHY</label></div>
          </div>
        </div>
      </div>
    </div>
  );
};
