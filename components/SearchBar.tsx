'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export function SearchBar({ initialSearch = '', category = '' }: { initialSearch?: string; category?: string }) {
  const router = useRouter();
  const [search, setSearch] = useState(initialSearch);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    const next = search.trim();
    if (next === initialSearch.trim()) return;
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams();
      if (category) params.set('category', category);
      if (next) params.set('search', next);
      startTransition(() => {
        router.replace(params.size ? `/?${params}` : '/', { scroll: false });
      });
    }, 250);
    return () => window.clearTimeout(handle);
  }, [search, initialSearch, router, category]);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const next = search.trim();
        const params = new URLSearchParams();
      if (category) params.set('category', category);
        if (next) params.set('search', next);
        startTransition(() => {
          router.replace(params.size ? `/?${params}` : '/', { scroll: false });
        });
      }}
      className="flex flex-col gap-2 sm:flex-row"
    >
      <label className="sr-only" htmlFor="directory-search">
        Search endpoints
      </label>
      <input
        id="directory-search"
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search by name, description, or URL"
        className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-ink placeholder:text-faint"
      />
      <button type="submit" className="rounded-full bg-warm px-5 py-3 text-sm font-medium text-warm-ink">
        Search
      </button>
      <p className="sr-only" aria-live="polite">
        {pending ? 'Searching the directory' : 'Directory ready'}
      </p>
    </form>
  );
}
