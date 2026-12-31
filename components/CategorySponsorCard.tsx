import type { CategorySponsorCard as Card } from '@/lib/category-sponsors';

/** Labelled Category Sponsor card shown first on page 1 of a human-facing category view. */
export function CategorySponsorCard({ card }: { card: Card }) {
  return (
    <article
      aria-label={`Category sponsor: ${card.name}`}
      className="lift flex w-full min-w-0 max-w-full flex-col rounded-card border border-line bg-surface p-5 shadow-card"
    >
      <div className="mb-3 flex w-full min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <h3 className="min-w-0 max-w-full grow basis-[18rem] text-lg font-semibold tracking-tight text-ink [overflow-wrap:anywhere]">
          <a href={card.destination} className="hover:underline" rel="sponsored noopener noreferrer" target="_blank">
            {card.name}
          </a>
        </h3>
        <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-warn-soft px-2 py-1 text-xs font-medium text-warn">
          Sponsored
        </span>
      </div>
      {card.description ? <p className="mb-4 text-sm text-muted">{card.description}</p> : null}
      <p className="mt-auto border-t border-line pt-4 text-xs text-faint">
        Category sponsor. Paid placement, not a verification result or endorsement.
      </p>
    </article>
  );
}
