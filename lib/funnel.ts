import { logRequest } from '@/lib/access-log';

export const FUNNEL_EVENTS = ['check_run', 'claim_start', 'claim_complete', 'outbound_click'] as const;

export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];

export function isFunnelEvent(value: string): value is FunnelEvent {
  return (FUNNEL_EVENTS as readonly string[]).includes(value);
}

type HeaderSource = { headers: { get(name: string): string | null } };

export async function logFunnel(request: HeaderSource, event: FunnelEvent, path: string): Promise<void> {
  await logRequest(request, { path, channel: 'funnel', mcpTool: event });
}

export function emptyFunnelCounts(): Record<FunnelEvent, number> {
  return { check_run: 0, claim_start: 0, claim_complete: 0, outbound_click: 0 };
}

export function tallyFunnel(tools: Array<string | null>): Record<FunnelEvent, number> {
  const counts = emptyFunnelCounts();
  for (const tool of tools) {
    if (!tool || !isFunnelEvent(tool)) continue;
    counts[tool] += 1;
  }
  return counts;
}
