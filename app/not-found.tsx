import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-20">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">That page is not in the directory</h1>
      <p className="mt-3 text-muted">The address does not match a listing or a page on this site.</p>
      <Link href="/" className="mt-6 inline-block rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink">
        Back to the directory
      </Link>
    </main>
  );
}
