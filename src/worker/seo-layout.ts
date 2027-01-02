import { INLINE_STYLES } from './inline-styles';

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface SeoShellOptions {
  title: string;
  description: string;
  canonicalUrl: string;
  origin: string;
  activeNav?: 'home' | 'fc-mobile' | 'fc-27' | 'blog' | 'pro';
  noIndex?: boolean;
  jsonLd?: Array<Record<string, unknown>>;
  scripts?: string[];
  bodyClass?: string;
  minimalChrome?: boolean;
  supportEmail?: string;
  content: string;
}

export function renderPageShell(opts: SeoShellOptions): string {
  const ogImage = `${opts.origin}/og-card.png`;
  const supportEmail = (opts.supportEmail || 'support@outbidfc.app').trim();
  const robots = opts.noIndex ? 'noindex, nofollow' : 'index, follow';
  const ldTags = (opts.jsonLd ?? [])
    .map(
      (obj) =>
        `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`,
    )
    .join('\n  ');
  const scriptTags = (opts.scripts ?? [])
    .map((src) => `<script type="module" src="${escapeHtml(src)}"></script>`)
    .join('\n  ');
  const preloadTags = (opts.scripts ?? [])
    .map((src) => `<link rel="modulepreload" href="${escapeHtml(src)}" />`)
    .join('\n  ');

  const navLink = (
    href: string,
    label: string,
    key: NonNullable<SeoShellOptions['activeNav']>,
  ) => {
    const active = opts.activeNav === key;
    return `<a href="${href}" class="nav-link ${active ? 'nav-link-active' : ''}"${active ? ' aria-current="page"' : ''}>${label}</a>`;
  };

  const headerHtml = opts.minimalChrome
    ? ''
    : `
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand-mark" aria-label="OutbidFC Home">
        <span class="brand-shield" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 64 64" fill="none">
            <path d="M32 8L52 16V31C52 44 43 52 32 56C21 52 12 44 12 31V16L32 8Z" stroke="url(#gradHeader)" stroke-width="4.5" stroke-linejoin="round"/>
            <path d="M23 36L39 20M31 20H39V28" stroke="#F59E0B" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
            <defs>
              <linearGradient id="gradHeader" x1="12" y1="8" x2="52" y2="56">
                <stop stop-color="#10B981"/><stop offset="1" stop-color="#38BDF8"/>
              </linearGradient>
            </defs>
          </svg>
        </span>
        <span class="brand-text">Outbid<span class="brand-accent">FC</span></span>
      </a>
      <nav class="site-nav" aria-label="Primary navigation">
        ${navLink('/fc-mobile', 'FC Mobile', 'fc-mobile')}
        ${navLink('/fc-27', 'EA FC 27', 'fc-27')}
        ${navLink('/blog', 'Guides', 'blog')}
        ${navLink('/pro', 'Creator Pro', 'pro')}
      </nav>
      <div class="header-cta">
        <a href="/fc-mobile#create-room" class="btn btn-primary btn-sm">Launch Room</a>
      </div>
    </div>
  </header>`;

  const footerHtml = opts.minimalChrome
    ? ''
    : `
  <footer class="site-footer">
    <div class="container footer-grid">
      <div>
        <div class="brand-text footer-brand">Outbid<span class="brand-accent">FC</span></div>
        <p class="footer-note">
          OutbidFC (Outbid FC) — the world&apos;s first free real-time multiplayer player auction platform built for FC Mobile Season 27 &amp; EA FC 27 creators, leagues, and friends.
        </p>
        <p class="footer-contact">
          Support &amp; Creator Collabs: <a href="mailto:${escapeHtml(supportEmail)}">${escapeHtml(supportEmail)}</a>
        </p>
        <p class="footer-disclaimer">
          Independent football auction platform. Not affiliated with, endorsed by, or sponsored by Electronic Arts Inc.
        </p>
      </div>
      <div>
        <h3 class="footer-heading">Auction Modes</h3>
        <ul class="footer-links">
          <li><a href="/fc-mobile">FC Mobile Season 27</a></li>
          <li><a href="/fc-27">EA FC 27 Auctions</a></li>
          <li><a href="/fc-27#create-room">Chaos Arena Preset</a></li>
          <li><a href="/fc-mobile#custom-pool">Custom CSV/JSON Pool</a></li>
        </ul>
      </div>
      <div>
        <h3 class="footer-heading">Guides &amp; Creators</h3>
        <ul class="footer-links">
          <li><a href="/blog">All Strategy Guides</a></li>
          <li><a href="/blog/how-to-host-fc-mobile-player-auction">FC Mobile Hosting Guide</a></li>
          <li><a href="/blog/fc-27-live-auction-rules-guide">FC 27 Auction Rules</a></li>
          <li><a href="/pro">Creator Pro &amp; OBS Mode</a></li>
        </ul>
      </div>
    </div>
    <div class="container footer-bottom">
      <span>© ${new Date().getUTCFullYear()} OutbidFC</span>
      <div style="display:flex;gap:14px;flex-wrap:wrap;">
        <a href="https://www.instagram.com/outbidfc/" target="_blank" rel="noopener">Instagram</a>
        <a href="mailto:${escapeHtml(supportEmail)}">Contact</a>
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a>
        <a href="/refund">Refunds</a>
        <a href="/sitemap.xml">Sitemap</a>
      </div>
    </div>
  </footer>`;

  return `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${escapeHtml(opts.title)}</title>
  <meta name="description" content="${escapeHtml(opts.description)}" />
  <meta name="robots" content="${robots}" />
  <link rel="canonical" href="${escapeHtml(opts.canonicalUrl)}" />
  <link rel="icon" type="image/x-icon" href="${escapeHtml(opts.origin)}/favicon.ico" />
  <link rel="shortcut icon" type="image/x-icon" href="${escapeHtml(opts.origin)}/favicon.ico" />
  <link rel="icon" type="image/png" sizes="48x48" href="${escapeHtml(opts.origin)}/favicon-48.png" />
  <link rel="icon" type="image/png" sizes="96x96" href="${escapeHtml(opts.origin)}/favicon-96.png" />
  <link rel="icon" type="image/png" sizes="192x192" href="${escapeHtml(opts.origin)}/favicon-192.png" />
  <link rel="icon" type="image/svg+xml" href="${escapeHtml(opts.origin)}/favicon.svg" />
  <link rel="apple-touch-icon" sizes="180x180" href="${escapeHtml(opts.origin)}/apple-touch-icon.png" />
  <link rel="manifest" href="${escapeHtml(opts.origin)}/site.webmanifest" />
  <meta name="application-name" content="OutbidFC" />
  <meta name="apple-mobile-web-app-title" content="OutbidFC" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="OutbidFC" />
  <meta property="og:title" content="${escapeHtml(opts.title)}" />
  <meta property="og:description" content="${escapeHtml(opts.description)}" />
  <meta property="og:url" content="${escapeHtml(opts.canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="OutbidFC — Live FC Mobile &amp; EA FC 27 Player Auction Simulator" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(opts.title)}" />
  <meta name="twitter:description" content="${escapeHtml(opts.description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
  <meta name="theme-color" content="#070A0F" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Outfit:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" media="print" onload="this.media='all'" />
  <noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Outfit:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" /></noscript>
  <style id="outbidfc-styles">${INLINE_STYLES}</style>
  ${preloadTags}
  ${ldTags}
</head>
<body class="${escapeHtml(opts.bodyClass ?? 'page-body')}">
  <a href="#main-content" class="skip-link">Skip to main content</a>
  ${headerHtml}
  ${opts.content}
  ${footerHtml}
  ${scriptTags}
</body>
</html>`;
}
