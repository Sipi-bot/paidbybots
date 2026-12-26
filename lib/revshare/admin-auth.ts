export function adminSecret(): string | null {
  const secret = process.env.ADMIN_SECRET?.trim() || process.env.CRON_SECRET?.trim() || '';
  return secret || null;
}

export function adminAuthorized(headers: { get(name: string): string | null }): boolean {
  const secret = adminSecret();
  if (!secret) return false;
  const header = headers.get('authorization');
  return header === `Bearer ${secret}`;
}
