// Keep this separate from the existing $49 Launch Boost checkout.
// An unset or invalid value disables checkout; there is no fallback payment link.
export function distributionBlastCheckout(
  value: string | undefined = process.env.NEXT_PUBLIC_STRIPE_LINK_DISTRIBUTION_BLAST,
): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'buy.stripe.com' ||
      url.username ||
      url.password ||
      url.port ||
      !/^\/[A-Za-z0-9_]+\/?$/.test(url.pathname)
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}
