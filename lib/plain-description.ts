export const PLAIN_DESCRIPTION_LIMIT = 500;

function decodeEntities(value: string): string {
  const named: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' };
  return value.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos|nbsp);?/gi, (whole, entity: string) => {
    const key = entity.toLowerCase();
    if (key in named) return named[key];
    if (key.startsWith('#')) {
      const code = key.startsWith('#x') ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
      if (code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)) return String.fromCodePoint(code);
      return '';
    }
    return whole;
  });
}

/** Plain-text seller description. Comparisons and placeholders such as <id> are kept. */
export function plainDescription(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let text = value;
  // Limit work on oversized seller input before processing.
  text = text.slice(0, 20000);
  for (let i = 0; i < 3; i++) {
    const before = text;
    text = text
      .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
      .replace(/<\s*(script|style|iframe|object|embed|svg|template)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
      .replace(/<\s*\/?\s*(?:a|abbr|b|body|br|button|code|div|em|embed|form|h[1-6]|head|hr|html|i|iframe|img|input|li|link|meta|object|ol|p|pre|script|span|strong|style|svg|table|tbody|td|template|th|tr|u|ul|video)\b[^>]*>/gi, ' ')
      .replace(/<\s*\/?\s*(?:script|style|iframe|object|embed|svg|img|meta|link|html|body)\b[^>]*$/gi, ' ');
    text = decodeEntities(text);
    if (text === before) break;
  }
  // Remove any markup left after decoding.
  text = text
    .replace(/<\s*\/?\s*(?:script|style|iframe|object|embed|svg|img|meta|link|html|body|div|a)\b[^>]*(?:>|$)/gi, ' ')
    .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  if (text.length > PLAIN_DESCRIPTION_LIMIT) {
    text = text.slice(0, PLAIN_DESCRIPTION_LIMIT);
    if (/[\uD800-\uDBFF]$/.test(text)) text = text.slice(0, -1);
    text = text.trim();
  }
  return text || null;
}
