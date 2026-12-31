import Link from 'next/link';

const links = [
  { href: '/#directory', label: 'Find an API' },
  { href: '/submit', label: 'List an endpoint' },
  { href: '/claim', label: 'Claim' },
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/dataset', label: 'Dataset' },
  { href: '/check', label: 'Check' },
  { href: '/health', label: 'Health report' },
  { href: '/docs/mcp', label: 'MCP' },
  { href: '/docs/partners', label: 'Partners' },
  { href: '/contact', label: 'Contact' },
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/attribution', label: 'Attribution' },
  { href: '/attribution-spec', label: 'Attribution spec' },
  { href: '/conflict-of-interest', label: 'Conflict of interest' },
];

export function SiteFooter() {
  const company = process.env.NEXT_PUBLIC_COMPANY_NAME || 'Sipiteno Ltd';
  const location = process.env.NEXT_PUBLIC_COMPANY_LOCATION || 'Larnaca, Cyprus';
  return (
    <footer className="mt-auto border-t border-line bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-muted">
        <p className="font-semibold text-ink">PaidByBots</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-4 gap-y-2">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-ink hover:underline">
              {link.label}
            </Link>
          ))}
        </nav>
        <p>
          © 2026 {company} · {location}
        </p>
        <p className="text-xs text-faint">
          x402 and the x402 logo design are trademarks of LF Projects, LLC. Not affiliated with the x402 Foundation, Coinbase or the Linux Foundation.
        </p>
        <a
          href="https://peerpush.com/p/paidbybots"
          target="_blank"
          rel="noopener"
          className="inline-block max-w-full self-start"
        >
          <img
            src="https://peerpush.com/p/paidbybots/badge.png"
            alt="PaidByBots on PeerPush"
            width={230}
            height={65}
            loading="lazy"
            style={{ width: 230, maxWidth: '100%', height: 'auto' }}
          />
        </a>
      </div>
    </footer>
  );
}
