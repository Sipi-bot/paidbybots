export function badgeDate(value: Date | null | undefined): string | null {
  if (!value || Number.isNaN(value.getTime())) return null;
  return value.toISOString().slice(0, 10);
}

export function verifiedBadgeSvg(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="280" height="44" role="img" aria-label="Live 402 verified ${date}">
  <rect width="280" height="44" rx="6" fill="#166534"/>
  <text x="140" y="18" text-anchor="middle" fill="#ffffff" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14">Live 402 verified</text>
  <text x="140" y="34" text-anchor="middle" fill="#bbf7d0" font-family="ui-sans-serif, system-ui, sans-serif" font-size="12">${date}</text>
</svg>`;
}
