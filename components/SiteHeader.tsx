import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';

const links = [
  { href: '/#directory', label: 'Find an API' },
  { href: '/submit', label: 'List' },
  { href: '/claim', label: 'Claim' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/check', label: 'Check' },
  { href: '/health', label: 'Health' },
  { href: '/docs/mcp', label: 'MCP' },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        <Link href="/" className="text-base font-semibold tracking-tight text-ink">
          PaidByBots
        </Link>
        <nav aria-label="Primary" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-ink">
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
