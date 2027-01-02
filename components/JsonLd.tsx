/** Serialize JSON for an inline script element without allowing it to close the element. */
export function serializeJsonLd(data: unknown): string {
  const escapes: Record<string, string> = {};
  for (const code of [0x3c, 0x3e, 0x26, 0x2028, 0x2029]) {
    escapes[String.fromCharCode(code)] = String.fromCharCode(92) + 'u' + code.toString(16).padStart(4, '0');
  }
  return Array.from(JSON.stringify(data) ?? 'null', (ch) => escapes[ch] ?? ch).join('');
}

export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
