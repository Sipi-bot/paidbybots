import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { siteOrigin } from '@/lib/discovery-docs';

export const BUY_LINK = 'https://buy.stripe.com/7sYbJ0dJhdVK5ci07u0x22Q';
const PDF_PATH = '/agentic-vc-chargeback-evidence-pack-7f3k9.pdf';

export const metadata: Metadata = {
  title: 'Agentic VC Chargeback Evidence Pack - what to do when an AI agent paid you',
  description:
    'PayPal moved agent orders settled with virtual cards out of Seller Protection on 23 Nov 2026. This pack gives merchants the checklist, evidence file template and chargeback response template to fight those disputes.',
  alternates: { canonical: '/agentic-chargeback-pack' },
  openGraph: {
    title: 'Agentic VC Chargeback Evidence Pack',
    description:
      'Checklist, evidence template and chargeback response template for orders an AI agent paid for with a PayPal virtual card.',
    url: `${siteOrigin()}/agentic-chargeback-pack`,
  },
};

const PACK_CONTENTS = [
  'What changed in the PayPal Agentic Commerce Merchant Virtual Card Terms (23 Nov 2026), section by section, in plain words.',
  'How one of these orders actually flows, from buyer authorization to the card chargeback landing on you.',
  'How to spot agentic virtual card orders in your system: BIN ranges, transaction indicators, and the PayPal confidentiality rules that come with them.',
  'A 12-point evidence checklist to collect on every agent order - including the mandate and criteria-match items card networks weigh most.',
  'A copy-paste evidence file template, one per disputed order.',
  'A chargeback response template ordered the way processors actually read: one-sentence summary first, mandate and criteria match in the body.',
  'The refund rules you must not break: same virtual card only, never cash, check or store credit.',
  'A fee audit to run with your processor once, then quarterly: interchange category, assessments, dispute fees, and your dispute ratio vs the 0.9 percent monitoring threshold.',
  'A seven-day preparation plan that ends with your support team knowing exactly how to handle an agent order.',
  'Every source cited, so you can verify each claim yourself.',
];

export default async function AgenticVcPackPage({
  searchParams,
}: {
  searchParams: Promise<{ paid?: string }>;
}) {
  const params = await searchParams;
  const paid = params.paid === '1';

  if (paid) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <PageHeader
          title="Payment received"
          lede="Your Agentic VC Chargeback Evidence Pack is ready. Download it, then do day 1 of the seven-day plan today."
        />
        <article className="mt-8 rounded-lg border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">Download the pack</h2>
          <p className="mt-2 text-sm text-muted">
            The PDF is about 10 pages and works on screen and in print. Keep one evidence file per
            disputed order, as the template shows.
          </p>
          <a
            href={PDF_PATH}
            className="mt-4 inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
            download
          >
            Download the Evidence Pack (PDF)
          </a>
        </article>
        <article className="mt-6 rounded-lg border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">If anything is off</h2>
          <p className="mt-2 text-sm text-muted">
            Reply to your Stripe receipt email within 30 days and you get a full refund - especially
            if the pack did not help you respond to your first agentic virtual card chargeback. No
            forms, no questions.
          </p>
        </article>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <PageHeader
        title="Agentic VC Chargeback Evidence Pack"
        lede="On 23 November 2026, PayPal moved orders that AI agents pay for with virtual cards out of Seller Protection. When the buyer disputes, you answer to the card network - with nothing that proves what the agent was allowed to buy. This pack fixes that."
      />

      <article className="mt-8 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">The dispute you cannot currently win</h2>
        <p className="mt-2 text-sm text-muted">
          A buyer tells their shopping agent to buy from you. PayPal settles it with a one-time
          virtual card, so your processor pays you. Weeks later the buyer files a chargeback: the
          agent bought without my permission. You have the delivery scan. You have the receipt. What
          you do not have is the buyer&apos;s mandate - the record of what they actually authorized
          the agent to do - because nobody told you to collect it. Card networks side with the
          cardholder when authorization is unproven. You lose the money, the goods, and pay the
          dispute fee on top.
        </p>
        <p className="mt-2 text-sm text-muted">
          PayPal&apos;s own agent marketing pages say Seller Protection extends to agentic
          transactions. The virtual card terms say those payments are not eligible. When PayPal
          decides to settle an agent order with a virtual card, the terms win, and PayPal decides -
          not you.
        </p>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">What is in the pack</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
          {PACK_CONTENTS.map((line) => (
            <li key={line.slice(0, 40)}>{line}</li>
          ))}
        </ol>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">The guarantee</h2>
        <p className="mt-2 text-sm text-muted">
          Use the pack to respond to your first agentic virtual card chargeback. If it does not
          help, reply to your receipt email within 30 days and you get a full refund. The risk is
          ours, because the better outcome for us is a merchant who wins a dispute and tells other
          merchants.
        </p>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Get it now - $29 one time</h2>
        <p className="mt-2 text-sm text-muted">
          No subscription, no login. Pay by card through Stripe, and the download opens immediately
          after payment. Written by the PaidByBots team, the same people who run the seller-safety
          checks on agent-payable endpoints.
        </p>
        <a
          href={BUY_LINK}
          className="mt-4 inline-flex rounded-full bg-warm px-5 py-2.5 text-sm font-medium text-warm-ink"
          rel="nofollow noopener"
        >
          Buy the Evidence Pack - $29
        </a>
        <p className="mt-3 text-xs text-muted">
          Agent purchases are scaling; the terms took effect before Black Friday 2026. Every week
          you wait is a week of agent orders you cannot currently defend.
        </p>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Questions</h2>
        <p className="mt-2 text-sm text-muted">
          <strong>Who is this for?</strong> Merchants who accept card and PayPal payments and see
          agent traffic they cannot identify - e-commerce, SaaS with checkout, agencies billing
          through card rails.
        </p>
        <p className="mt-2 text-sm text-muted">
          <strong>Is this legal advice?</strong> No. It is operational guidance built from the
          published PayPal terms and card-network dispute practice. For a specific live dispute,
          follow your processor&apos;s instructions too.
        </p>
        <p className="mt-2 text-sm text-muted">
          <strong>Delivery?</strong> Instant PDF download after payment. Sources are cited on the
          last page, so you can verify every claim.
        </p>
      </article>

      <p className="mt-6 text-xs text-muted">
        PaidByBots / Sipiteno Ltd. Sources: PayPal Agentic Commerce Merchant Virtual Card Terms
        (updated 23 November 2026), PYMNTS via Merchant Fraud Journal (2 December 2026), Tech Times
        (24 November 2026). See also the{' '}
        <Link href="/about" className="text-warm hover:underline">
          directory
        </Link>{' '}
        and{' '}
        <Link href="/price-transparency" className="text-warm hover:underline">
          price transparency
        </Link>
        .
      </p>
    </main>
  );
}
