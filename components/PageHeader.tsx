import Link from 'next/link';

export function PageHeader({
  title,
  lede,
}: {
  title: string;
  lede?: string;
}) {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Link href="/" className="text-sm text-warm hover:underline">
          ← Directory
        </Link>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{title}</h1>
        {lede ? <p className="mt-3 max-w-2xl text-base text-muted">{lede}</p> : null}
      </div>
    </header>
  );
}
