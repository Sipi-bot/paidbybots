export interface SponsoredShelfConfig { id: string; name: string; startsAt: string; endsAt: string; listingIds: string[]; }
export function activeSponsoredShelf(now = new Date()): SponsoredShelfConfig | null {
  const raw = process.env.SPONSORED_SHELF_JSON;
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as SponsoredShelfConfig;
    if (!c.id || !c.name || !Array.isArray(c.listingIds)) return null;
    const start = new Date(c.startsAt); const end = new Date(c.endsAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    if (now < start || now >= end) return null; // auto-off at end date
    return { ...c, listingIds: c.listingIds.slice(0, 6) }; // max 6
  } catch { return null; }
}
export function previewSponsoredShelf(): SponsoredShelfConfig | null {
  const raw = process.env.SPONSORED_SHELF_JSON;
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as SponsoredShelfConfig;
    if (!c.id || !c.name || !Array.isArray(c.listingIds)) return null;
    return { ...c, listingIds: c.listingIds.slice(0, 6) };
  } catch { return null; }
}
