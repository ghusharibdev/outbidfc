import React, { useEffect, useState } from 'react';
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
  return club.length > 8 ? club.slice(0, 7).toUpperCase() : club.toUpperCase();
}

export const PlayerCardView: React.FC<{
  card: PlayerCard | RedactedPlayerCard;
  compact?: boolean;
  isDoubleValue?: boolean;
  isDiscounted?: boolean;
}> = ({ card, compact, isDoubleValue, isDiscounted }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [shieldFailed, setShieldFailed] = useState(false);
  const [flagFailed, setFlagFailed] = useState(false);
  const [clubFailed, setClubFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setShieldFailed(false);
    setFlagFailed(false);
    setClubFailed(false);
  }, [card.id]);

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
            <div className="fc-shield-stats-6col">
              <div className="fc-st6"><label>PAC</label><span>??</span></div>
              <div className="fc-st6"><label>SHO</label><span>??</span></div>
              <div className="fc-st6"><label>PAS</label><span>??</span></div>
              <div className="fc-st6"><label>DRI</label><span>??</span></div>
              <div className="fc-st6"><label>DEF</label><span>??</span></div>
              <div className="fc-st6"><label>PHY</label><span>??</span></div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Real official EA FC shield card when shieldUrl is available
  if (card.shieldUrl && !shieldFailed) {
    return (
      <div className={`fc-official-shield ${compact ? 'fc-official-shield-compact' : ''}`}>
        {(isDoubleValue || isDiscounted) && (
          <div className={`fc-official-shield-tag ${isDoubleValue ? 'tag-double' : 'tag-cut'}`}>
            {isDoubleValue ? '2× LOT' : 'PRICE CUT'}
          </div>
        )}
        <img
          src={card.shieldUrl}
          alt={`${card.name} ${card.ovr} ${card.position}`}
          className="fc-official-shield-img"
          loading="eager"
          referrerPolicy="no-referrer"
          onError={() => setShieldFailed(true)}
        />
      </div>
    );
  }

  const showImage = Boolean(card.imageUrl && !imgFailed);
  const isCutout = Boolean(
    card.imageUrl?.startsWith('/portraits/') ||
      card.imageUrl?.includes('pulse.ea.com') ||
      card.imageUrl?.startsWith('data:image/webp'),
  );
  const flagLabel = card.nationCode ?? NATION_SHORT[card.nation] ?? card.nation.slice(0, 3).toUpperCase();
  const isGk = card.posGroup === 'GK';
  const statLabels = isGk
    ? ['DIV', 'HAN', 'KIC', 'REF', 'SPD', 'POS']
    : ['PAC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY'];
  const statValues = [
    card.stats.pac,
    card.stats.sho,
    card.stats.pas,
    card.stats.dri,
    card.stats.def,
    card.stats.phy,
  ];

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
          </div>

          <div
            className={`fc-shield-portrait-wrap ${isCutout ? 'fc-shield-portrait-cutout-wrap' : ''}`}
          >
            {showImage ? (
              <img
                src={card.imageUrl}
                alt={card.name}
                className={`fc-shield-portrait ${isCutout ? 'fc-shield-portrait-cutout' : 'fc-shield-portrait-photo'}`}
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
          <div className="fc-shield-stats-6col">
            {statLabels.map((lbl, idx) => (
              <div className="fc-st6" key={lbl}>
                <label>{lbl}</label>
                <span>{statValues[idx]}</span>
              </div>
            ))}
          </div>
          <div className="fc-shield-badges-row">
            {card.nationFlagUrl && !flagFailed ? (
              <img
                src={card.nationFlagUrl}
                alt={card.nation}
                title={card.nation}
                className="fc-badge-flag"
                referrerPolicy="no-referrer"
                onError={() => setFlagFailed(true)}
              />
            ) : (
              <span className="fc-shield-chip" title={card.nation}>
                {flagLabel}
              </span>
            )}
            {card.clubBadgeUrl && !clubFailed ? (
              <img
                src={card.clubBadgeUrl}
                alt={card.club}
                title={card.club}
                className="fc-badge-club"
                referrerPolicy="no-referrer"
                onError={() => setClubFailed(true)}
              />
            ) : card.club === 'Icons' ? (
              <span className="fc-badge-icon-crest" title="Icon" aria-label="Icon">
                <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" aria-hidden="true">
                  <path
                    d="M12 2.2L20 5.4V11.8C20 16.9 16.4 20.4 12 21.8C7.6 20.4 4 16.9 4 11.8V5.4L12 2.2Z"
                    fill="#b69348"
                    stroke="#fff7d6"
                    strokeWidth="1.35"
                  />
                  <path
                    d="M12 6.8L13.45 10.05L17 10.4L14.3 12.75L15.1 16.2L12 14.35L8.9 16.2L9.7 12.75L7 10.4L10.55 10.05L12 6.8Z"
                    fill="#fffdf2"
                  />
                </svg>
              </span>
            ) : (
              <span className="fc-badge-club-pill" title={card.club}>
                {shortClub(card.club)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
