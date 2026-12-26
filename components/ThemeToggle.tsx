'use client';

import { useEffect, useState } from 'react';

type ThemeChoice = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'pbb-theme';

function applyTheme(choice: ThemeChoice) {
  if (choice === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', choice);
}

export function ThemeToggle() {
  const [choice, setChoice] = useState<ThemeChoice>('system');

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') setChoice(stored);
  }, []);

  function select(next: ThemeChoice) {
    setChoice(next);
    applyTheme(next);
    if (next === 'system') window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, next);
  }

  return (
    <div className="inline-flex rounded-full border border-line bg-surface p-1" role="group" aria-label="Color theme">
      {(['system', 'light', 'dark'] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={choice === option}
          onClick={() => select(option)}
          className={`rounded-full px-3 py-1 text-xs capitalize ${
            choice === option ? 'bg-ink text-canvas' : 'text-muted'
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
