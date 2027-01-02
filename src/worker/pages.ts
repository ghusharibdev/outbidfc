import { getPoolById, getPoolSummaries, getPublicModeMeta } from '../data/pools';
import { BLOG_POSTS, getBlogPost } from './blog-data';
import { HERO_ASSETS } from './hero-assets';
import { escapeHtml, renderPageShell } from './seo-layout';
import type { GameMode } from '../shared/types';

function renderPoolCards(mode: GameMode): string {
  const pools = getPoolSummaries(mode);
  return pools
    .map(
      (p) => `
    <article class="surface-card pool-card">
      <div class="pool-card-top">
        <span class="pill ${mode === 'fc-mobile' ? 'pill-cyan' : 'pill-amber'}">${escapeHtml(p.badge)}</span>
        <span class="mono-muted">OVR ${escapeHtml(p.ovrRange)}</span>
      </div>
      <h3 class="card-title">${escapeHtml(p.name)}</h3>
      <p class="card-desc">${escapeHtml(p.description)}</p>
      <div class="pool-stats">
        <span><strong>${p.playerCount}</strong> cards</span>
        <span><strong>$${p.defaultBudget}M</strong> budget</span>
        <span>GK ${p.counts.GK} · DEF ${p.counts.DEF} · MID ${p.counts.MID} · ATT ${p.counts.ATT}</span>
      </div>
    </article>`,
    )
    .join('');
}

function renderFaqList(faqs: Array<{ q: string; a: string }>): string {
  return faqs
    .map(
      (f) => `
    <details class="faq-item">
      <summary>${escapeHtml(f.q)}</summary>
      <p>${escapeHtml(f.a)}</p>
    </details>`,
    )
    .join('');
}

function renderShieldSsr(p: import('../shared/types').PlayerCard, extraClass: string): string {
  if (p.shieldUrl) {
    return `
  <div class="${extraClass}" tabindex="0">
    <div class="fc-official-shield">
      <img src="${escapeHtml(p.shieldUrl)}" alt="${escapeHtml(p.name)} ${p.ovr} ${escapeHtml(p.position)}" class="fc-official-shield-img" loading="eager" decoding="sync" fetchpriority="high" referrerpolicy="no-referrer" />
    </div>
  </div>`;
  }
  const shortClub = p.club === 'Icons' ? 'ICON' : p.club.slice(0, 7).toUpperCase();
  const isCutout =
    Boolean(p.imageUrl?.includes('pulse.ea.com')) || Boolean(p.imageUrl?.startsWith('data:image/webp'));
  const fallbackInitials = escapeHtml(
    p.name
      .split(/\s+/)
      .map((w) => w[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase(),
  );
  const imgHtml = p.imageUrl
    ? `<img src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.name)}" class="fc-shield-portrait ${isCutout ? 'fc-shield-portrait-cutout' : 'fc-shield-portrait-photo'}" loading="eager" decoding="sync" fetchpriority="high" referrerpolicy="no-referrer" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'" /><div class="fc-shield-fallback" style="display:none">${fallbackInitials}</div>`
    : `<div class="fc-shield-fallback">${fallbackInitials}</div>`;
  const isGk = p.posGroup === 'GK';
  const labels = isGk ? ['DIV', 'HAN', 'KIC', 'REF', 'SPD', 'POS'] : ['PAC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY'];
  const vals = [p.stats.pac, p.stats.sho, p.stats.pas, p.stats.dri, p.stats.def, p.stats.phy];
  const statsHtml = labels
    .map((lbl, idx) => `<div class="fc-st6"><label>${lbl}</label><span>${vals[idx]}</span></div>`)
    .join('');
  const flagHtml = p.nationFlagUrl
    ? `<img src="${escapeHtml(p.nationFlagUrl)}" alt="${escapeHtml(p.nation)}" class="fc-badge-flag" loading="eager" decoding="sync" referrerpolicy="no-referrer" />`
    : `<span class="fc-shield-chip">${escapeHtml((p.nationCode ?? p.nation.slice(0, 3)).toUpperCase())}</span>`;
  const iconCrestSvg = `<span class="fc-badge-icon-crest" title="Icon" aria-label="Icon"><svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" aria-hidden="true"><path d="M12 2.2L20 5.4V11.8C20 16.9 16.4 20.4 12 21.8C7.6 20.4 4 16.9 4 11.8V5.4L12 2.2Z" fill="url(#iconCrestFill)" stroke="#fff7d6" stroke-width="1.35"/><path d="M12 6.8L13.45 10.05L17 10.4L14.3 12.75L15.1 16.2L12 14.35L8.9 16.2L9.7 12.75L7 10.4L10.55 10.05L12 6.8Z" fill="#fffdf2"/><defs><linearGradient id="iconCrestFill" x1="4" y1="2.2" x2="20" y2="21.8" gradientUnits="userSpaceOnUse"><stop stop-color="#f7e3a1"/><stop offset="0.52" stop-color="#b69348"/><stop offset="1" stop-color="#5d481b"/></linearGradient></defs></svg></span>`;
  const clubHtml = p.clubBadgeUrl
    ? `<img src="${escapeHtml(p.clubBadgeUrl)}" alt="${escapeHtml(p.club)}" class="fc-badge-club" loading="eager" decoding="sync" referrerpolicy="no-referrer" />`
    : p.club === 'Icons'
      ? iconCrestSvg
      : `<span class="fc-badge-club-pill">${escapeHtml(shortClub)}</span>`;
  return `
  <div class="${extraClass}" tabindex="0">
    <div class="fc-shield fc-shield-${escapeHtml(p.rarity)}">
      <div class="fc-shield-inner">
        <div class="fc-shield-shine"></div>
        <div class="fc-shield-top-badge">${escapeHtml(p.program)}</div>
        <div class="fc-shield-header">
          <div class="fc-shield-meta-col">
            <div class="fc-shield-ovr">${p.ovr}</div>
            <div class="fc-shield-pos">${escapeHtml(p.position)}</div>
          </div>
          <div class="fc-shield-portrait-wrap ${isCutout ? 'fc-shield-portrait-cutout-wrap' : ''}">${imgHtml}</div>
        </div>
        <div class="fc-shield-lower">
          <div class="fc-shield-name">${escapeHtml(p.name)}</div>
          <div class="fc-shield-divider"></div>
          <div class="fc-shield-stats-6col">${statsHtml}</div>
          <div class="fc-shield-badges-row">${flagHtml}${clubHtml}</div>
        </div>
      </div>
    </div>
  </div>`;
}

export function renderHomePage(origin: string, supportEmail = 'support@outbidfc.app'): string {
  const fcmPools = getPoolSummaries('fc-mobile');
  const fc27Pools = getPoolSummaries('fc-27');
  const fcmCardCount = fcmPools.reduce((sum, p) => sum + p.playerCount, 0);
  const fc27CardCount = fc27Pools.reduce((sum, p) => sum + p.playerCount, 0);
  const metaPool = getPoolById('fcm-weekly-meta')?.players ?? [];
  const fc27StarsPool = getPoolById('fc27-world-cup')?.players ?? [];
  const rawLeft = metaPool.find((p) => p.name.toLowerCase().includes('yamal')) ?? metaPool[0];
  const rawCenter =
    fc27StarsPool.find((p) => p.name.toLowerCase().includes('mbapp')) ?? fc27StarsPool[0];
  const rawRight =
    metaPool.find((p) => {
      const n = p.name.toLowerCase();
      return n.includes('pele') || n.includes('pelé');
    }) ??
    getPoolById('fcm-icons')?.players.find((p) => {
      const n = p.name.toLowerCase();
      return n.includes('pele') || n.includes('pelé');
    });
  const showcaseLeft = rawLeft
    ? {
        ...rawLeft,
        imageUrl: HERO_ASSETS.yamalPortrait,
        nationFlagUrl: HERO_ASSETS.yamalFlag,
        clubBadgeUrl: HERO_ASSETS.yamalClub,
      }
    : undefined;
  const showcaseCenter = rawCenter
    ? {
        ...rawCenter,
        shieldUrl: undefined,
        imageUrl: HERO_ASSETS.mbappePortrait,
        nationFlagUrl: HERO_ASSETS.mbappeFlag,
        clubBadgeUrl: HERO_ASSETS.mbappeClub,
      }
    : undefined;
  const showcaseRight = rawRight
    ? {
        ...rawRight,
        name: 'Pelé',
        program: 'Prime Icon',
        rarity: 'icon' as const,
        club: 'Icons',
        imageUrl: HERO_ASSETS.iconPortrait,
        nationFlagUrl: HERO_ASSETS.iconFlag,
        clubBadgeUrl: undefined,
      }
    : undefined;
  const faqs = [
    {
      q: 'Is OutbidFC free to play?',
      a: 'Yes. OutbidFC (also searched as Outbid FC) is completely free for players. Standard multiplayer rooms for both FC Mobile and EA FC 27—including Mystery Cards, Steal Tokens, Price Cuts, Chaos Events, AI Bots, and OBS Clean Mode—require no login.',
    },
    {
      q: 'What makes OutbidFC different from regular football draft websites?',
      a: "OutbidFC is the world's first free live multiplayer auction platform built for both FC Mobile Season 27 (108–124 OVR, including Winter Wonders) and EA FC 27 (84–95 OVR). It combines real-time bidding, smart position-accurate pitch boards, mystery reveals, steal tokens, chaos events, AI bots, and clean OBS overlays.",
    },
    {
      q: 'How do weekly FC Mobile updates work?',
      a: 'New FC Mobile promo pools are refreshed weekly after the Thursday reset, and hosts can paste custom CSV or JSON player lists anytime to run brand-new drops immediately.',
    },
    {
      q: 'Can I play solo if my friends are offline?',
      a: 'Yes! Add 1 to 3 built-in AI Bot Managers when creating a room to test budgets, practice steal timing, or record solo auction videos.',
    },
    {
      q: 'How do I contact support or request a custom creator pool?',
      a: `Email ${supportEmail} anytime for creator collaborations, custom FC Mobile or EA FC 27 player pools, bug reports, or Creator Pro assistance.`,
    },
  ];

  const latestPosts = BLOG_POSTS.slice(0, 3)
    .map(
      (post) => `
    <a href="/blog/${escapeHtml(post.slug)}" class="surface-card blog-card">
      <div class="blog-card-meta">
        <span class="pill pill-emerald">${escapeHtml(post.category)}</span>
        <span class="mono-muted">${escapeHtml(post.readTime)}</span>
      </div>
      <h3 class="card-title">${escapeHtml(post.title)}</h3>
      <p class="card-desc">${escapeHtml(post.description)}</p>
      <span class="read-more">Read guide →</span>
    </a>`,
    )
    .join('');

  const content = `
  <main id="main-content" tabindex="-1">
    <section class="hero-section">
      <div class="container">
        <div class="hero-grid">
          <div class="hero-copy">
            <div class="eyebrow">
              <span class="live-dot"></span>
              World&apos;s First Free FC Mobile &amp; EA FC 27 Live Auction Arena
            </div>
            <h1 class="hero-title">
              OutbidFC: Live Auction Stage for <span class="text-gradient">FC Mobile</span> &amp; <span class="text-gradient-gold">FC 27</span>
            </h1>
            <p class="hero-subtitle">
              Play the world&apos;s first free live multiplayer auction platform for FC Mobile &amp; EA FC 27 on OutbidFC (Outbid FC)—zero login, Winter Wonders &amp; Season 27 drops, position-smart pitch boards, mystery reveals, steal tokens, chaos events, and clean OBS overlays.
            </p>
            <div class="hero-actions">
              <a href="/fc-mobile" class="btn btn-primary btn-lg">Play FC Mobile Mode</a>
              <a href="/fc-27" class="btn btn-secondary btn-lg">Play EA FC 27 Mode</a>
            </div>
            <div class="hero-trust">
              <span>✓ Free forever for players</span>
              <span>✓ No signup required</span>
              <span>✓ Mobile &amp; OBS ready</span>
            </div>
          </div>

          <div class="hero-showcase" aria-label="Featured FC-style player cards">
            <div class="hero-showcase-glow"></div>
            <div class="hero-fan">
              ${showcaseLeft ? renderShieldSsr(showcaseLeft, 'hero-fan-left') : ''}
              ${showcaseCenter ? renderShieldSsr(showcaseCenter, 'hero-fan-center') : ''}
              ${showcaseRight ? renderShieldSsr(showcaseRight, 'hero-fan-right') : ''}
            </div>
          </div>
        </div>

        <div class="hero-modes-strip">
          <a href="/fc-mobile" class="mode-tile mode-tile-cyan">
            <div class="mode-tile-head">
              <span class="pill pill-cyan">Season 27</span>
              <span class="mono-muted">108–124 OVR</span>
            </div>
            <h2>FC Mobile</h2>
            <p>High-OVR promo stars, Icons, Rising Stars &amp; weekly Thursday drops.</p>
            <div class="mode-tile-foot">
              <span>${fcmCardCount} Cards · ${fcmPools.length} Pools</span>
              <span class="mode-go">Enter Arena →</span>
            </div>
          </a>
          <a href="/fc-27" class="mode-tile mode-tile-amber">
            <div class="mode-tile-head">
              <span class="pill pill-amber">Chaos Preset</span>
              <span class="mono-muted">86–95 OVR</span>
            </div>
            <h2>EA FC 27</h2>
            <p>Official FC ratings, UCL Live &amp; Icons pools with one-click Chaos Ruleset.</p>
            <div class="mode-tile-foot">
              <span>${fc27CardCount} Cards · ${fc27Pools.length} Pools</span>
              <span class="mode-go">Enter Arena →</span>
            </div>
          </a>
        </div>
      </div>
    </section>

    <section id="create-room" class="section">
      <div class="container">
        <div class="section-head">
          <h2>Launch or Join a Live Auction</h2>
          <p>Start a multiplayer room, solo demo vs AI bots, or import your own CSV/JSON player pool.</p>
        </div>
        <div id="lobby-root" data-default-mode="fc-mobile">
          <div class="lobby-skeleton">Loading live room creator…</div>
        </div>
      </div>
    </section>

    <section class="section section-alt">
      <div class="container">
        <div class="section-head">
          <h2>Built for Creators, Leagues &amp; Pure Chaos</h2>
          <p>Every rule is toggleable—play strict competitive drafting or turn every twist on maximum.</p>
        </div>
        <div class="feature-grid">
          <div class="surface-card feature-card">
            <div class="feature-icon icon-amber">?</div>
            <h3>Mystery Position Cards</h3>
            <p>Hide the player's name and OVR behind a sleek Mystery Shield until the gavel drops or someone steals the lot.</p>
          </div>
          <div class="surface-card feature-card">
            <div class="feature-icon icon-rose">⚡</div>
            <h3>Steal Window &amp; Tokens</h3>
            <p>Give every manager 1–3 steal tokens to hijack a rival's winning bid for +15% inside a tense 6.5-second window.</p>
          </div>
          <div class="surface-card feature-card">
            <div class="feature-icon icon-emerald">!</div>
            <h3>Toggleable Chaos Events</h3>
            <p>Transfer Bans, -15% Budget Cuts, Sponsor Cash hikes, Luxury Tax Audits, Double Value Lots, and Flash Blitz payouts.</p>
          </div>
          <div class="surface-card feature-card">
            <div class="feature-icon icon-cyan">TV</div>
            <h3>OBS Clean Broadcast Mode</h3>
            <p>One-click 16:9 widescreen capture mode with subtle audio cues, deal/overpay gauges, and tactical pitch boards.</p>
          </div>
          <div class="surface-card feature-card">
            <div class="feature-icon icon-violet">CSV</div>
            <h3>Custom Pool Importer</h3>
            <p>Paste any CSV or JSON list for league nights, nation-only challenges, or fresh Thursday FC Mobile promo drops.</p>
          </div>
          <div class="surface-card feature-card">
            <div class="feature-icon icon-emerald">XI</div>
            <h3>Auto Tournament Simulation</h3>
            <p>Finish with a simulated round-robin league, champion banner, Best Bargain award, and Biggest Overpay roast.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-head section-head-row">
          <div>
            <h2>Latest Auction Guides &amp; Playbooks</h2>
            <p>Learn how to host better rooms, budget smartly, and record creator-grade videos.</p>
          </div>
          <a href="/blog" class="btn btn-secondary btn-sm">View all guides</a>
        </div>
        <div class="blog-grid">${latestPosts}</div>
      </div>
    </section>

    <section class="section section-alt">
      <div class="container narrow">
        <div class="section-head">
          <h2>Frequently Asked Questions</h2>
        </div>
        <div class="faq-list">${renderFaqList(faqs)}</div>
      </div>
    </section>
  </main>`;

  return renderPageShell({
    title: 'OutbidFC (Outbid FC) — FC Mobile & FC 27 Auction Game',
    description:
      'Play free live FC auctions on OutbidFC (Outbid FC) for FC Mobile Season 27 & EA FC 27. Real player cards, mystery reveals, steals, chaos events & OBS mode.',
    canonicalUrl: `${origin}/`,
    origin,
    activeNav: 'home',
    supportEmail,
    scripts: ['/assets/lobby.js'],
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'OutbidFC',
        alternateName: ['Outbid FC', 'OutbidFC Auction', 'outbidfc.app'],
        url: `${origin}/`,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: 'OutbidFC',
        alternateName: ['Outbid FC'],
        description:
          'Independent live multiplayer football player auction platform for FC Mobile Season 27 and EA FC 27.',
        url: `${origin}/`,
        email: supportEmail,
        sameAs: [
          'https://www.instagram.com/outbidfc/',
          'https://outbidfc.gumroad.com',
          'https://github.com/ghusharibdev/outbidfc',
        ],
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: supportEmail,
        },
        logo: {
          '@type': 'ImageObject',
          url: `${origin}/icon-512.png`,
          width: 512,
          height: 512,
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'OutbidFC',
        alternateName: ['Outbid FC'],
        url: `${origin}/`,
        applicationCategory: 'GameApplication',
        operatingSystem: 'Web',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        description:
          'Real-time multiplayer football player auction simulator for FC Mobile Season 27 and EA FC 27.',
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
    content,
  });
}

export function renderModePage(
  origin: string,
  mode: GameMode,
  supportEmail = 'support@outbidfc.app',
): string {
  const isMobile = mode === 'fc-mobile';
  const meta = getPublicModeMeta(mode);
  const path = isMobile ? '/fc-mobile' : '/fc-27';

  const faqs = isMobile
    ? [
        {
          q: 'Are FC Mobile promo cards included up to 124 OVR?',
          a: 'Yes. The Season 27 Weekly Meta and Icons pools include balanced GK, DEF, MID, and ATT cards up to 124 OVR alongside a Rising Stars 108–116 value pool.',
        },
        {
          q: 'How often does the FC Mobile pool refresh?',
          a: 'Featured pools refresh on a weekly Thursday schedule, and you can paste custom promo cards anytime via the built-in CSV/JSON importer.',
        },
      ]
    : [
        {
          q: 'Does /fc-27 include a ready-made chaos auction preset?',
          a: 'Yes. Click the Chaos Arena Preset to load the Official Stars pool, $200M budget, 4-3-3 pitch board, mystery position cards, 2 steal tokens, unsold price cuts, and toggleable chaos events.',
        },
        {
          q: 'Can I turn off unexpected events like Transfer Bans?',
          a: 'Absolutely. You can disable all chaos events or switch individual events (Transfer Ban, Budget Cut, Sponsor Cash, Luxury Tax, Double Value, Flash Blitz) on or off.',
        },
      ];

  const content = `
  <main id="main-content" tabindex="-1">
    <section class="hero-section hero-compact">
      <div class="container">
        <nav class="breadcrumbs" aria-label="Breadcrumb">
          <a href="/">Home</a> <span>/</span> <span>${isMobile ? 'FC Mobile' : 'EA FC 27'}</span>
        </nav>
        <div class="eyebrow">
          <span class="live-dot ${isMobile ? 'dot-cyan' : 'dot-amber'}"></span>
          ${isMobile ? "World's First · FC Mobile Live Multiplayer Auction" : "World's First · EA FC 27 Live Multiplayer Auction"}
        </div>
        <h1 class="hero-title">
          ${isMobile ? 'FC Mobile <span class="text-gradient">Player Auction</span> Arena' : 'EA FC 27 <span class="text-gradient-gold">Player Auction</span> Arena'}
        </h1>
        <p class="hero-subtitle">
          ${
            isMobile
              ? "The world's first dedicated live multiplayer bidding platform for FC Mobile leagues and creators. Draft Winter Wonders, Season 27 meta stars, and Icons with position-smart pitch boards, mystery reveals, steals, and custom pools."
              : "The world's first dedicated live multiplayer auction arena for EA FC 27 leagues and creators. Draft Official Stars, UCL Live, and Icons with position-smart pitch boards, mystery reveals, steals, chaos events, and clean OBS capture."
          }
        </p>
        <div class="hero-trust">
          <span>Season: <strong>${escapeHtml(meta.season)}</strong></span>
          <span>Real FC Ratings &amp; Cutouts</span>
          <span>${isMobile ? 'OVR Scale: 108–124' : 'OVR Scale: 86–95'}</span>
        </div>
      </div>
    </section>

    <section id="create-room" class="section">
      <div class="container">
        <div class="section-head">
          <h2>${isMobile ? 'Create an FC Mobile Auction Room' : 'Create an EA FC 27 Auction Room'}</h2>
          <p>Share the generated 6-character code with friends or launch instantly against AI bots.</p>
        </div>
        <div id="lobby-root" data-default-mode="${mode}">
          <div class="lobby-skeleton">Loading ${isMobile ? 'FC Mobile' : 'EA FC 27'} auction creator…</div>
        </div>
      </div>
    </section>

    <section id="custom-pool" class="section section-alt">
      <div class="container">
        <div class="section-head">
          <h2>Built-In ${isMobile ? 'FC Mobile' : 'EA FC 27'} Player Pools</h2>
          <p>Balanced across GK, DEF, MID, and ATT so every manager can complete a starting XI.</p>
        </div>
        <div class="pool-grid">${renderPoolCards(mode)}</div>
      </div>
    </section>

    <section class="section">
      <div class="container narrow">
        <div class="section-head">
          <h2>${isMobile ? 'FC Mobile Auction FAQ' : 'EA FC 27 Auction FAQ'}</h2>
        </div>
        <div class="faq-list">${renderFaqList(faqs)}</div>
        <div class="inline-cta">
          <span>Looking for the other mode?</span>
          <a href="${isMobile ? '/fc-27' : '/fc-mobile'}" class="btn btn-secondary btn-sm">
            Switch to ${isMobile ? 'EA FC 27' : 'FC Mobile'} →
          </a>
        </div>
      </div>
    </section>
  </main>`;

  return renderPageShell({
    title: isMobile
      ? 'FC Mobile Auction Game (Season 27) | OutbidFC'
      : 'EA FC 27 Player Auction Game | OutbidFC',
    description: isMobile
      ? 'Host live FC Mobile Season 27 player auctions with 108–124 OVR promo cards, Icons, mystery reveals, steal tokens, chaos events & custom CSV pool import.'
      : 'Play free EA FC 27 multiplayer player auctions with Official Stars, UCL Live & Icons pools. Real FC cards, mystery reveals, steals, chaos events & OBS mode.',
    canonicalUrl: `${origin}${path}`,
    origin,
    activeNav: mode,
    supportEmail,
    scripts: ['/assets/lobby.js'],
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: isMobile ? 'FC Mobile' : 'EA FC 27',
            item: `${origin}${path}`,
          },
        ],
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
    content,
  });
}

export interface RenderRoomOptions {
  initialRoom?: unknown | null;
  notFound?: boolean;
}

export function renderRoomPage(
  origin: string,
  code: string,
  opts?: RenderRoomOptions,
): string {
  const safeCode = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const notFound = Boolean(opts?.notFound);
  const initialJson = opts?.initialRoom
    ? `<script id="initial-room-data" type="application/json">${JSON.stringify(opts.initialRoom).replace(/</g, '\\u003c')}</script>`
    : '';
  const content = `
  <div id="room-root" data-room-code="${escapeHtml(safeCode)}" data-not-found="${notFound ? 'true' : 'false'}">
    ${
      notFound
        ? `<div class="room-loading" style="padding:24px;text-align:center;">
      <span class="pill pill-rose">Room Not Found</span>
      <h1 style="font-size:clamp(1.7rem,4vw,2.3rem);margin:6px 0 0;">Room ${escapeHtml(safeCode)} Doesn&apos;t Exist</h1>
      <p style="max-width:420px;margin:0;color:var(--text-muted);">Double-check the 6-character code or launch a brand-new FC Mobile or EA FC 27 auction room below.</p>
      <div class="cta-row" style="justify-content:center;margin-top:8px;">
        <a href="/fc-mobile" class="btn btn-primary btn-md">New FC Mobile Room</a>
        <a href="/fc-27" class="btn btn-secondary btn-md">New EA FC 27 Room</a>
        <a href="/" class="btn btn-ghost btn-md">Home</a>
      </div>
    </div>`
        : `<div class="room-loading">
      <div class="spinner"></div>
      <p>Connecting to live auction room <strong>${escapeHtml(safeCode)}</strong>…</p>
    </div>`
    }
  </div>
  ${initialJson}`;

  return renderPageShell({
    title: `Room ${safeCode} — Live Auction | OutbidFC`,
    description: `Live multiplayer OutbidFC auction room ${safeCode}.`,
    canonicalUrl: `${origin}/room/${safeCode}`,
    origin,
    noIndex: true,
    minimalChrome: true,
    bodyClass: 'room-body',
    scripts: ['/assets/room.js'],
    content,
  });
}

export function renderBlogIndexPage(origin: string, supportEmail = 'support@outbidfc.app'): string {
  const cards = BLOG_POSTS.map(
    (post) => `
    <a href="/blog/${escapeHtml(post.slug)}" class="surface-card blog-card">
      <div class="blog-card-meta">
        <span class="pill pill-emerald">${escapeHtml(post.category)}</span>
        <span class="mono-muted">${escapeHtml(post.readTime)}</span>
      </div>
      <h2 class="card-title">${escapeHtml(post.title)}</h2>
      <p class="card-desc">${escapeHtml(post.description)}</p>
      <div class="blog-card-foot">
        <span class="read-more">Read article →</span>
      </div>
    </a>`,
  ).join('');

  const content = `
  <main id="main-content" tabindex="-1" class="section">
    <div class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>/</span> <span>Guides</span>
      </nav>
      <div class="section-head">
        <h1 class="page-h1">FC Mobile &amp; FC 27 Auction Guides</h1>
        <p>Tactics, Thursday reset schedules, live auction rulesets, and OBS overlay walkthroughs.</p>
      </div>
      <div class="blog-grid">${cards}</div>
    </div>
  </main>`;

  return renderPageShell({
    title: 'FC Mobile & FC 27 Auction Guides | OutbidFC',
    description:
      'Guides on hosting FC Mobile Season 27 player auctions, EA FC 27 live auction rules, weekly Thursday drops, bidding strategies, and OBS overlays.',
    canonicalUrl: `${origin}/blog`,
    origin,
    activeNav: 'blog',
    supportEmail,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: `${origin}/blog` },
        ],
      },
    ],
    content,
  });
}

export function renderBlogPostPage(
  origin: string,
  slug: string,
  supportEmail = 'support@outbidfc.app',
): string | null {
  const post = getBlogPost(slug);
  if (!post) return null;

  const sectionsHtml = post.sections
    .map(
      (sec) => `
    <section class="article-section">
      <h2>${escapeHtml(sec.heading)}</h2>
      ${sec.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
      ${
        sec.bullets
          ? `<ul>${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
          : ''
      }
    </section>`,
    )
    .join('');

  const otherPosts = BLOG_POSTS.filter((p) => p.slug !== slug)
    .slice(0, 2)
    .map(
      (p) => `
    <a href="/blog/${escapeHtml(p.slug)}" class="surface-card blog-card">
      <div class="blog-card-meta">
        <span class="pill pill-emerald">${escapeHtml(p.category)}</span>
        <span class="mono-muted">${escapeHtml(p.readTime)}</span>
      </div>
      <h3 class="card-title">${escapeHtml(p.title)}</h3>
      <span class="read-more">Read next →</span>
    </a>`,
    )
    .join('');

  const content = `
  <main id="main-content" tabindex="-1" class="section">
    <div class="container narrow">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>/</span> <a href="/blog">Guides</a> <span>/</span> <span>${escapeHtml(post.category)}</span>
      </nav>
      <article class="article-shell">
        <div class="blog-card-meta">
          <span class="pill pill-emerald">${escapeHtml(post.category)}</span>
          <span class="mono-muted">${escapeHtml(post.readTime)}</span>
        </div>
        <h1 class="article-title">${escapeHtml(post.title)}</h1>
        <p class="article-lead">${escapeHtml(post.description)}</p>
        ${sectionsHtml}
        <section class="article-section">
          <h2>Frequently Asked Questions</h2>
          <div class="faq-list">${renderFaqList(post.faqs)}</div>
        </section>
        <div class="article-cta">
          <div>
            <h3>Ready to try it live?</h3>
            <p>Open a free multiplayer auction room with friends or AI bots—no signup needed.</p>
          </div>
          <div class="cta-row">
            <a href="/fc-mobile" class="btn btn-primary btn-sm">Launch FC Mobile</a>
            <a href="/fc-27" class="btn btn-secondary btn-sm">Launch FC 27</a>
          </div>
        </div>
      </article>
      <div class="related-block">
        <h3>More Guides</h3>
        <div class="blog-grid blog-grid-2">${otherPosts}</div>
      </div>
    </div>
  </main>`;

  return renderPageShell({
    title: `${post.title} | OutbidFC`,
    description: post.description,
    canonicalUrl: `${origin}/blog/${post.slug}`,
    origin,
    activeNav: 'blog',
    supportEmail,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: post.title,
        description: post.description,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt,
        author: { '@type': 'Organization', name: 'OutbidFC' },
        publisher: {
          '@type': 'Organization',
          name: 'OutbidFC',
          logo: {
            '@type': 'ImageObject',
            url: `${origin}/icon-512.png`,
            width: 512,
            height: 512,
          },
        },
        mainEntityOfPage: `${origin}/blog/${post.slug}`,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: post.faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
    content,
  });
}

export interface ProPageOptions {
  checkoutUrl: string;
  gumroadProUrl?: string;
  gumroadSetupUrl?: string;
  paddleEnv?: string;
  paddleClientToken?: string;
  paddleProPriceId?: string;
  paddleSetupPriceId?: string;
  supportEmail?: string;
}

export function renderProPage(origin: string, opts: ProPageOptions): string {
  const email = (opts.supportEmail || 'support@outbidfc.app').trim();
  const gumroadProUrl = (opts.gumroadProUrl ?? '').trim();
  const gumroadSetupUrl = (opts.gumroadSetupUrl ?? '').trim();
  const hasGumroadPro = gumroadProUrl.startsWith('https://');
  const hasGumroadSetup = gumroadSetupUrl.startsWith('https://');
  const hasPaddlePro = !hasGumroadPro && Boolean(opts.paddleClientToken?.trim() && opts.paddleProPriceId?.trim());
  const hasPaddleSetup = !hasGumroadSetup && Boolean(opts.paddleClientToken?.trim() && opts.paddleSetupPriceId?.trim());
  const hasCheckout = opts.checkoutUrl.trim().startsWith('http');

  const proCtaHtml = hasGumroadPro
    ? `<a href="${escapeHtml(gumroadProUrl)}?wanted=true" class="btn btn-primary btn-lg btn-block" data-gumroad-overlay-checkout="true">Upgrade to Creator Pro — $9/mo</a>`
    : hasPaddlePro
      ? `<button type="button" class="btn btn-primary btn-lg btn-block" data-paddle-price="${escapeHtml(opts.paddleProPriceId!.trim())}">Upgrade to Creator Pro — $9/mo</button>`
      : hasCheckout
        ? `<a href="${escapeHtml(opts.checkoutUrl)}" target="_blank" rel="noopener" class="btn btn-primary btn-lg btn-block">Upgrade to Creator Pro</a>`
        : `<a href="mailto:${escapeHtml(email)}?subject=OutbidFC%20Creator%20Pro%20Access" class="btn btn-primary btn-lg btn-block">Request Creator Pro Access</a>`;

  const setupCtaHtml = hasGumroadSetup
    ? `<a href="${escapeHtml(gumroadSetupUrl)}?wanted=true" class="btn btn-secondary btn-lg btn-block" data-gumroad-overlay-checkout="true">Book Custom Setup — $49</a>`
    : hasPaddleSetup
      ? `<button type="button" class="btn btn-secondary btn-lg btn-block" data-paddle-price="${escapeHtml(opts.paddleSetupPriceId!.trim())}">Book Custom Setup — $49</button>`
      : `<a href="mailto:${escapeHtml(email)}?subject=Custom%20OutbidFC%20Tournament%20Setup" class="btn btn-secondary btn-lg btn-block">Book Custom Setup</a>`;

  const gumroadScriptHtml = hasGumroadPro || hasGumroadSetup
    ? `<script src="https://gumroad.com/js/gumroad.js" defer></script>`
    : '';

  const paddleScriptHtml = hasPaddlePro || hasPaddleSetup
    ? `<script src="https://cdn.paddle.com/paddle/v2/paddle.js"></script>
  <script>
    (function () {
      var statusEl = document.getElementById('paddle-checkout-status');
      function showStatus(msg) {
        if (!statusEl) return;
        statusEl.textContent = msg;
        statusEl.hidden = false;
      }
      var initialized = false;
      if (window.Paddle) {
        try {
          ${opts.paddleEnv === 'sandbox' ? "window.Paddle.Environment.set('sandbox');" : ''}
          window.Paddle.Initialize({
            token: ${JSON.stringify(opts.paddleClientToken!.trim())},
            eventCallback: function (ev) {
              if (!ev) return;
              if (ev.name === 'checkout.completed') {
                var txnId = ev.data && ev.data.transaction_id ? String(ev.data.transaction_id) : '';
                window.location.href = txnId
                  ? '/pro/success?txn=' + encodeURIComponent(txnId)
                  : '/pro/success';
              } else if (ev.name === 'checkout.error' || ev.name === 'checkout.failed') {
                showStatus('Checkout is currently awaiting domain verification or encountered an error. Please try again shortly or email ${escapeHtml(email)} for immediate setup.');
              }
            },
            checkout: {
              settings: {
                displayMode: 'overlay',
                theme: 'dark',
                successUrl: ${JSON.stringify(`${origin}/pro/success`)}
              }
            }
          });
          initialized = true;
        } catch (err) {
          showStatus('Checkout could not initialize right now. Please refresh or email ${escapeHtml(email)}.');
        }
      }
      document.querySelectorAll('[data-paddle-price]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var priceId = btn.getAttribute('data-paddle-price');
          if (!priceId) return;
          if (!initialized || !window.Paddle || !window.Paddle.Checkout) {
            showStatus('Secure checkout is temporarily unavailable. Please try again shortly or email ${escapeHtml(email)} for immediate setup.');
            return;
          }
          if (statusEl) statusEl.hidden = true;
          try {
            window.Paddle.Checkout.open({
              items: [{ priceId: priceId, quantity: 1 }]
            });
          } catch (err) {
            showStatus('Checkout is currently awaiting domain verification or encountered an error. Please try again shortly or email ${escapeHtml(email)} for immediate setup.');
          }
        });
      });
    })();
  </script>`
    : '';

  const content = `
  <main id="main-content" tabindex="-1" class="section">
    <div class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>/</span> <span>Creator Pro</span>
      </nav>
      <div class="section-head center">
        <span class="pill pill-amber">Hybrid Creator Model</span>
        <h1 class="page-h1">Free for Every Player. Built for Creators &amp; Leagues.</h1>
        <p class="hero-subtitle mx-auto">
          The world&apos;s first live multiplayer FC Mobile &amp; EA FC 27 auction platform stays 100% free and ad-free inside live auctions. Creators and Discord league organizers can unlock branded broadcast overlays and custom tournament presets.
        </p>
      </div>

      <div class="pricing-grid">
        <div class="surface-card pricing-card">
          <div class="pricing-tier">Community</div>
          <div class="pricing-price">$0<span> / forever</span></div>
          <p class="card-desc pricing-desc">Everything friends and leagues need to run live FC Mobile &amp; FC 27 auctions.</p>
          <ul class="pricing-list">
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Unlimited live rooms (up to 8 managers)</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Both FC Mobile &amp; EA FC 27 modes</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Mystery Cards, Steals &amp; Chaos Events</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>AI Bot Managers (0–3) for solo play</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Custom CSV/JSON pool importer</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>OBS Clean Mode (subtle watermark)</span></li>
          </ul>
          <div class="pricing-footer">
            <a href="/fc-mobile#create-room" class="btn btn-secondary btn-lg btn-block">Play Free Now</a>
            <p class="pricing-micro">No signup required · Free forever</p>
          </div>
        </div>

        <div class="surface-card pricing-card pricing-card-pro">
          <div class="pricing-badge">Most Popular</div>
          <div class="pricing-tier">Creator Pro</div>
          <div class="pricing-price">$9<span> / month</span></div>
          <p class="card-desc pricing-desc">Turn your auctions into a custom-branded broadcast show in minutes.</p>
          <ul class="pricing-list">
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Everything in Community Free</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Remove OutbidFC watermark in OBS Mode</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Custom channel name &amp; brand accent</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Save unlimited pools &amp; rule presets</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>High-res summary &amp; thumbnail export</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Priority Thursday promo pack updates</span></li>
          </ul>
          <div class="pricing-footer">
            ${proCtaHtml}
            <p class="pricing-micro">Cancel anytime · <a href="/refund">14-day refund policy</a></p>
          </div>
        </div>

        <div class="surface-card pricing-card">
          <div class="pricing-tier">Custom Event Setup</div>
          <div class="pricing-price">$49<span> one-time</span></div>
          <p class="card-desc pricing-desc">Bespoke tournament branding for YouTube collaborations &amp; Discord seasons.</p>
          <ul class="pricing-list">
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Custom theme &amp; tournament header</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Pre-loaded league roster &amp; ratings JSON</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Sponsor logo placement on OBS stage</span></li>
            <li><span class="check-icon" aria-hidden="true">✓</span> <span>Dedicated setup walkthrough</span></li>
          </ul>
          <div class="pricing-footer">
            ${setupCtaHtml}
            <p class="pricing-micro">One-time fee · <a href="/refund">14-day refund policy</a></p>
          </div>
        </div>
      </div>

      <p class="pricing-trust-strip">
        Global checkout processed securely by <strong>Gumroad</strong> (Merchant of Record — Cards, Apple Pay, Google Pay &amp; PayPal).
      </p>
      <p class="pricing-trust-strip" style="margin-top:8px;">
        Already upgraded? <a href="/pro/success" style="color:#7dd3fc;text-decoration:underline;text-underline-offset:3px;">Activate or recover your Creator Pro key</a>
      </p>
      <p class="pricing-trust-strip" style="margin-top:6px;">
        Creator collab, custom league pool, or billing question? Email <a href="mailto:${escapeHtml(email)}" style="color:#7dd3fc;text-decoration:underline;text-underline-offset:3px;">${escapeHtml(email)}</a>.
      </p>
      <div id="paddle-checkout-status" class="checkout-status" role="status" aria-live="polite" hidden></div>

      <div class="surface-card legal-box">
        <h3>Payment, Policies &amp; Fan-Project Notice</h3>
        <p>
          Our checkout is conducted by our authorized online reseller <strong>Gumroad</strong>. Gumroad acts as the Merchant of Record for all Creator Pro and Custom Event Setup orders, handling customer receipts, applicable taxes, and returns. Need invoice or team billing assistance? Contact <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>.
        </p>
        <p style="margin-top:10px;">
          Read our <a href="/terms">Terms of Service</a> · <a href="/privacy">Privacy Policy</a> · <a href="/refund">Refund Policy</a>. OutbidFC sells live multiplayer auction software and broadcast overlay tooling.
        </p>
      </div>
    </div>
  </main>
  ${gumroadScriptHtml}${paddleScriptHtml}`;

  return renderPageShell({
    title: 'Creator Pro & Custom OBS Auction Branding | OutbidFC',
    description:
      'OutbidFC is free for players forever. Upgrade to Creator Pro ($9/mo) for watermark-free OBS overlays, custom channel branding, and bespoke league auction setups.',
    canonicalUrl: `${origin}/pro`,
    origin,
    activeNav: 'pro',
    supportEmail: email,
    content,
  });
}

export function renderProSuccessPage(origin: string, supportEmail = 'support@outbidfc.app'): string {
  const email = (supportEmail || 'support@outbidfc.app').trim();
  const content = `
  <main id="main-content" tabindex="-1" class="section">
    <div class="container narrow" style="text-align:center; padding: 48px 20px;">
      <span class="pill pill-emerald" style="margin-bottom: 14px;">Creator Pro Activation</span>
      <h1 class="page-h1">Activate Your Creator Pro Key</h1>
      <p class="hero-subtitle mx-auto">
        Thank you for supporting OutbidFC. Your Gumroad license key is included in your receipt email. Paste it below to unlock watermark-free OBS overlays and custom channel branding in every live room.
      </p>

      <div class="surface-card pro-claim-card">
        <div id="pro-claim-status" class="checkout-status" role="status" aria-live="polite" hidden></div>

        <div id="pro-key-result" hidden>
          <div class="field-label" style="margin-bottom:6px;">Creator Pro Status</div>
          <div class="pro-key-box">
            <span id="pro-key-value">Active on This Device</span>
          </div>
          <p class="pricing-micro" id="pro-key-meta" style="margin-top:10px;"></p>
          <p class="pricing-micro" style="margin-top:6px;">Secured with an encrypted HttpOnly session (max 3 devices). Inside any live room, click <strong>Brand</strong> to set your channel name, accent color, and copy or rotate your clean OBS URL.</p>
        </div>

        <form id="pro-activate-form" class="pro-activate-form" novalidate>
          <label for="pro-activate-input" class="field-label" style="display:block;text-align:left;margin-bottom:6px;">
            Enter Gumroad License Key (or Creator Pro Key / Transaction ID)
          </label>
          <div class="pro-activate-row">
            <input
              id="pro-activate-input"
              class="input"
              type="text"
              placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX"
              autocomplete="off"
            />
            <button type="submit" id="pro-activate-btn" class="btn btn-primary btn-md">Activate</button>
          </div>
          <button type="button" id="pro-reset-devices-btn" class="btn btn-amber btn-md" style="margin-top:10px;width:100%;" hidden>
            Reset Other Devices &amp; Activate Here
          </button>
        </form>
      </div>

      <div class="cta-row" style="justify-content:center; margin-top: 24px;">
        <a href="/fc-mobile" class="btn btn-primary btn-lg">Launch Watermark-Free FC Mobile Room</a>
        <a href="/fc-27" class="btn btn-secondary btn-lg">Launch EA FC 27 Room</a>
      </div>
      <p class="pricing-micro" style="margin-top:18px;">
        Need help claiming your order or setting up custom branding? Email <a href="mailto:${escapeHtml(email)}" style="color:#7dd3fc;text-decoration:underline;">${escapeHtml(email)}</a>.
      </p>
    </div>
  </main>
  <script>
    (function () {
      var statusEl = document.getElementById('pro-claim-status');
      var resultEl = document.getElementById('pro-key-result');
      var keyEl = document.getElementById('pro-key-value');
      var metaEl = document.getElementById('pro-key-meta');
      var form = document.getElementById('pro-activate-form');
      var input = document.getElementById('pro-activate-input');
      var resetBtn = document.getElementById('pro-reset-devices-btn');
      var pendingKey = '';

      function setStatus(msg, tone) {
        if (!statusEl) return;
        statusEl.textContent = msg;
        statusEl.className = 'checkout-status' + (tone === 'ok' ? ' checkout-status-ok' : '');
        statusEl.hidden = !msg;
      }

      function showActive(plan, activeDevices, maxDevices) {
        if (!resultEl || !keyEl || !metaEl) return;
        keyEl.textContent = plan === 'setup' ? 'Custom Event Setup — Active' : 'Creator Pro — Active';
        metaEl.textContent = typeof activeDevices === 'number'
          ? 'Active on ' + activeDevices + ' / ' + (maxDevices || 3) + ' devices.'
          : 'Active on this device.';
        resultEl.hidden = false;
        if (resetBtn) resetBtn.hidden = true;
      }

      function activateKey(key, replaceOldest) {
        pendingKey = key;
        setStatus('Activating Creator Pro on this device…', 'info');
        fetch('/api/pro/activate', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: key, replaceOldest: Boolean(replaceOldest) })
        })
          .then(function (r) { return r.json().then(function (d) { return { status: r.status, data: d }; }); })
          .then(function (res) {
            if (res.status === 409 && res.data && res.data.code === 'DEVICE_LIMIT') {
              setStatus(res.data.error || 'Device limit reached (max 3 devices).', 'info');
              if (resetBtn) resetBtn.hidden = false;
              return;
            }
            if (res.data && res.data.active) {
              setStatus('Creator Pro unlocked! An encrypted session is now active in this browser.', 'ok');
              showActive(res.data.plan || 'pro', res.data.activeDevices, res.data.maxDevices);
              if (input) input.value = '';
            } else {
              setStatus((res.data && res.data.error) || 'That key was not found or is no longer active.', 'info');
            }
          })
          .catch(function () {
            setStatus('Could not activate key right now. Please try again.', 'info');
          });
      }

      function pollClaim(txn, triesLeft) {
        setStatus('Confirming your payment and issuing your key…', 'info');
        fetch('/api/pro/claim?txn=' + encodeURIComponent(txn))
          .then(function (r) { return r.json().then(function (d) { return { status: r.status, data: d }; }); })
          .then(function (res) {
            if (res.data && res.data.found && res.data.licenseKey) {
              activateKey(res.data.licenseKey, false);
              return;
            }
            if (res.status === 400) {
              setStatus(res.data && res.data.error ? res.data.error : 'Invalid transaction ID.', 'info');
              return;
            }
            if (triesLeft > 1) {
              setTimeout(function () { pollClaim(txn, triesLeft - 1); }, 1500);
            } else {
              setStatus('Your payment is still syncing. Paste your key below in a moment, or email ${escapeHtml(email)}.', 'info');
            }
          })
          .catch(function () {
            if (triesLeft > 1) {
              setTimeout(function () { pollClaim(txn, triesLeft - 1); }, 1500);
            } else {
              setStatus('Could not reach activation server right now. Please try again shortly.', 'info');
            }
          });
      }

      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          if (pendingKey) activateKey(pendingKey, true);
        });
      }

      if (form && input) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var val = (input.value || '').trim();
          if (!val) {
            setStatus('Enter your Gumroad license key (or Creator Pro key / txn_...).', 'info');
            return;
          }
          if (/^txn_/i.test(val)) {
            pollClaim(val, 6);
          } else {
            activateKey(val.toUpperCase(), false);
          }
        });
      }

      var params = new URLSearchParams(window.location.search);
      var txnParam = (params.get('txn') || '').trim();
      if (txnParam) {
        if (input) input.value = txnParam;
        pollClaim(txnParam, 10);
      } else {
        fetch('/api/pro/session', { credentials: 'same-origin' })
          .then(function (r) { return r.json(); })
          .then(function (data) {
            if (data && data.active) {
              setStatus('Creator Pro is active on this device.', 'ok');
              showActive(data.plan || 'pro', data.activeDevices, data.maxDevices);
            }
          })
          .catch(function () {});
      }
    })();
  </script>`;

  return renderPageShell({
    title: 'Activate Creator Pro | OutbidFC',
    description: 'Activate or recover your OutbidFC Creator Pro key for watermark-free OBS overlays and custom channel branding.',
    canonicalUrl: `${origin}/pro/success`,
    origin,
    noIndex: true,
    supportEmail: email,
    content,
  });
}

export function renderTermsPage(origin: string, supportEmail = 'support@outbidfc.app'): string {
  const updated = 'December 31, 2026';
  const content = `
  <main id="main-content" tabindex="-1" class="section">
    <div class="container narrow">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>/</span> <span>Terms of Service</span>
      </nav>
      <article class="article-shell">
        <h1 class="article-title">Terms of Service</h1>
        <p class="article-lead">Last updated: ${updated}. These terms govern your use of OutbidFC (<a href="${escapeHtml(origin)}" style="color:#38bdf8;">${escapeHtml(origin)}</a>).</p>

        <section class="article-section">
          <h2>1. Service Description</h2>
          <p>OutbidFC provides browser-based real-time multiplayer football auction simulation software, tactical pitch boards, custom pool import tools, and broadcast overlay tooling for creators, leagues, and friends. OutbidFC is not a gambling site, wagering service, or virtual currency marketplace.</p>
        </section>

        <section class="article-section">
          <h2>2. Orders, Billing &amp; Merchant of Record</h2>
          <p>Paid plans — <strong>Creator Pro ($9/month)</strong> and <strong>Custom Event Setup ($49 one-time)</strong> — are billed through <strong>Gumroad</strong>, our authorized Merchant of Record. Gumroad handles invoicing, applicable taxes/VAT, payment security, and refund processing. Subscriptions renew monthly unless cancelled prior to the next billing date.</p>
        </section>

        <section class="article-section">
          <h2>3. Acceptable Use</h2>
          <ul>
            <li>You may not abuse, flood, or attempt to disrupt live WebSocket rooms or API endpoints.</li>
            <li>You are responsible for ensuring any custom CSV/JSON pool data or logos you upload comply with applicable rights.</li>
            <li>We may suspend rooms or accounts engaged in unlawful activity, spam, or platform abuse.</li>
          </ul>
        </section>

        <section class="article-section">
          <h2>4. Unofficial Fan-Project Disclaimer</h2>
          <p>OutbidFC is an independent software product and is not affiliated with, endorsed by, or sponsored by Electronic Arts Inc. We sell software tools and overlay infrastructure only.</p>
        </section>

        <section class="article-section">
          <h2>5. Contact</h2>
          <p>Questions about these Terms or your subscription? Contact us at <a href="mailto:${escapeHtml(supportEmail)}" style="color:#38bdf8;">${escapeHtml(supportEmail)}</a>.</p>
        </section>
      </article>
    </div>
  </main>`;

  return renderPageShell({
    title: 'Terms of Service | OutbidFC',
    description: 'Terms of Service for OutbidFC live auction software, Creator Pro subscriptions, and Gumroad billing.',
    canonicalUrl: `${origin}/terms`,
    origin,
    supportEmail,
    content,
  });
}

export function renderPrivacyPage(origin: string, supportEmail = 'support@outbidfc.app'): string {
  const updated = 'December 31, 2026';
  const content = `
  <main id="main-content" tabindex="-1" class="section">
    <div class="container narrow">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>/</span> <span>Privacy Policy</span>
      </nav>
      <article class="article-shell">
        <h1 class="article-title">Privacy Policy</h1>
        <p class="article-lead">Last updated: ${updated}. OutbidFC collects only the minimal data required to operate live auction rooms and process optional paid orders.</p>

        <section class="article-section">
          <h2>1. Room &amp; Gameplay Data</h2>
          <p>Standard multiplayer play requires no account registration. Nicknames, room codes, bids, and squad selections are stored temporarily on our real-time game servers solely to synchronize active sessions. Your browser saves a temporary reconnect token for your active room.</p>
        </section>

        <section class="article-section">
          <h2>2. Payment Data</h2>
          <p>All payments for Creator Pro and Custom Event Setup are processed directly by <strong>Gumroad</strong> (Merchant of Record). OutbidFC does <strong>not</strong> see, store, or process credit card numbers or banking credentials. Gumroad shares only basic order confirmation details (license key, product, subscription status) necessary to fulfill your purchase.</p>
        </section>

        <section class="article-section">
          <h2>3. Hosting, Security &amp; Logs</h2>
          <p>OutbidFC runs on global edge servers, which may log anonymized operational metrics (request status, latency, error diagnostics) to keep the service reliable and secure.</p>
        </section>

        <section class="article-section">
          <h2>4. Your Rights &amp; Contact</h2>
          <p>You may request deletion of any support correspondence or customer order records we hold by emailing <a href="mailto:${escapeHtml(supportEmail)}" style="color:#38bdf8;">${escapeHtml(supportEmail)}</a>.</p>
        </section>
      </article>
    </div>
  </main>`;

  return renderPageShell({
    title: 'Privacy Policy | OutbidFC',
    description: 'Privacy Policy explaining how OutbidFC handles ephemeral auction room data, local storage, and Gumroad billing privacy.',
    canonicalUrl: `${origin}/privacy`,
    origin,
    supportEmail,
    content,
  });
}

export function renderRefundPage(origin: string, supportEmail = 'support@outbidfc.app'): string {
  const updated = 'December 31, 2026';
  const content = `
  <main id="main-content" tabindex="-1" class="section">
    <div class="container narrow">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>/</span> <span>Refund Policy</span>
      </nav>
      <article class="article-shell">
        <h1 class="article-title">Refund &amp; Cancellation Policy</h1>
        <p class="article-lead">Last updated: ${updated}. All paid purchases on OutbidFC are backed by a clear 14-day refund policy processed through Gumroad.</p>

        <section class="article-section">
          <h2>1. Creator Pro Monthly Subscriptions ($9/month)</h2>
          <ul>
            <li><strong>14-Day Refund Window:</strong> If you are not satisfied with Creator Pro, request a full refund within <strong>14 days</strong> of your initial charge or renewal date—no hassle.</li>
            <li><strong>Cancel Anytime:</strong> You can cancel your subscription at any time via the manage link in your Gumroad receipt email or by contacting us. Your access continues until the end of the current paid period with no future charges.</li>
          </ul>
        </section>

        <section class="article-section">
          <h2>2. Custom Event Setup ($49 one-time)</h2>
          <p>If we have not yet delivered your custom overlay setup or roster import, you may request a full refund within <strong>14 days</strong> of purchase. Once delivered and accepted, partial or goodwill refunds are reviewed case by case.</p>
        </section>

        <section class="article-section">
          <h2>3. How to Request a Refund</h2>
          <p>Reply directly to your Gumroad receipt email, or email <a href="mailto:${escapeHtml(supportEmail)}" style="color:#38bdf8;">${escapeHtml(supportEmail)}</a> with your order ID and email address. Approved refunds are issued back to your original payment method by Gumroad (typically 3–10 business days depending on your bank).</p>
        </section>
      </article>
    </div>
  </main>`;

  return renderPageShell({
    title: 'Refund & Cancellation Policy | OutbidFC',
    description: 'Clear 14-day refund and cancellation policy for OutbidFC Creator Pro subscriptions and Custom Event Setups.',
    canonicalUrl: `${origin}/refund`,
    origin,
    supportEmail,
    content,
  });
}

const STATIC_SITEMAP_LASTMOD = '2027-01-01';

export function renderSitemapXml(origin: string): string {
  const urls: Array<{ loc: string; lastmod: string; priority: string; freq: string }> = [
    { loc: `${origin}/`, lastmod: STATIC_SITEMAP_LASTMOD, priority: '1.0', freq: 'weekly' },
    { loc: `${origin}/fc-mobile`, lastmod: STATIC_SITEMAP_LASTMOD, priority: '0.95', freq: 'weekly' },
    { loc: `${origin}/fc-27`, lastmod: STATIC_SITEMAP_LASTMOD, priority: '0.95', freq: 'weekly' },
    { loc: `${origin}/blog`, lastmod: STATIC_SITEMAP_LASTMOD, priority: '0.85', freq: 'weekly' },
    { loc: `${origin}/pro`, lastmod: STATIC_SITEMAP_LASTMOD, priority: '0.75', freq: 'monthly' },
    ...BLOG_POSTS.map((p) => ({
      loc: `${origin}/blog/${p.slug}`,
      lastmod: p.updatedAt,
      priority: '0.8',
      freq: 'monthly',
    })),
  ];
  const entries = urls
    .map(
      (u) => `  <url>
    <loc>${escapeHtml(u.loc)}</loc>
    <lastmod>${escapeHtml(u.lastmod)}</lastmod>
    <changefreq>${u.freq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>`;
}

export function renderNotFoundPage(origin: string, supportEmail = 'support@outbidfc.app'): string {
  const content = `
  <main id="main-content" tabindex="-1" class="section">
    <div class="container narrow" style="text-align:center; padding: 60px 20px;">
      <span class="pill pill-rose" style="margin-bottom: 14px;">404 · Not Found</span>
      <h1 class="page-h1">That Pitch Doesn&apos;t Exist</h1>
      <p class="hero-subtitle mx-auto">
        The page you requested moved or never existed. Jump right back into a live auction arena below.
      </p>
      <div class="cta-row" style="justify-content:center;">
        <a href="/fc-mobile" class="btn btn-primary btn-lg">FC Mobile Arena</a>
        <a href="/fc-27" class="btn btn-secondary btn-lg">EA FC 27 Arena</a>
        <a href="/blog" class="btn btn-ghost btn-lg">Guides</a>
      </div>
      <p style="margin-top:20px;font-size:0.86rem;color:var(--text-muted);">
        Need help or found a broken link? Email <a href="mailto:${escapeHtml(supportEmail)}" style="color:#7dd3fc;text-decoration:underline;">${escapeHtml(supportEmail)}</a>.
      </p>
    </div>
  </main>`;

  return renderPageShell({
    title: 'Page Not Found | OutbidFC',
    description: 'The requested OutbidFC page could not be found.',
    canonicalUrl: `${origin}/404`,
    origin,
    noIndex: true,
    supportEmail,
    content,
  });
}

export function renderRobotsTxt(origin: string): string {
  return `User-agent: *
Allow: /
Disallow: /room/
Disallow: /api/

User-agent: Googlebot-Image
Allow: /

Sitemap: ${origin}/sitemap.xml
`;
}

export function renderLlmsTxt(origin: string): string {
  const guideLines = BLOG_POSTS.map(
    (p) => `- [${p.title}](${origin}/blog/${p.slug}): ${p.description}`,
  ).join('\n');

  return `# OutbidFC

> The world's first free real-time multiplayer football player auction simulator for FC Mobile Season 27 and EA FC 27.

OutbidFC (also known as Outbid FC, available at ${origin}/) lets friends, Discord leagues, and content creators host live timed player auctions with zero signup required. Features include real EA FC player ratings and cutouts, 4-3-3/4-4-2/4-2-3-1/3-5-2 pitch boards, mystery position reveals, steal tokens (+15% hijack window), unsold price cuts, toggleable chaos events (Transfer Ban, Budget Cut, Sponsor Cash, Luxury Tax, Double Value, Flash Blitz), AI Bot Managers (0–3), custom CSV/JSON pool import, automated tournament simulation, and OBS Clean Mode.

## Core Pages
- [OutbidFC Home](${origin}/): Create or join a live multiplayer auction room.
- [FC Mobile Auction Arena](${origin}/fc-mobile): Season 27 high-OVR promo pools (108–124 OVR), Icons, and Rising Stars.
- [EA FC 27 Auction Arena](${origin}/fc-27): Official Stars (86–91 OVR), UCL Live, Icons, and one-click Chaos Arena Preset.
- [Strategy Guides & Blog](${origin}/blog): Hosting playbooks, rules, weekly drop schedules, and OBS guides.
- [Creator Pro](${origin}/pro): Optional creator branding and custom tournament setup.

## Guides
${guideLines}

## Contact & Policies
- Support: support@outbidfc.app
- [Terms of Service](${origin}/terms)
- [Privacy Policy](${origin}/privacy)
- [Refund Policy](${origin}/refund)
`;
}
