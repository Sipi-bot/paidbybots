import { categorySponsorCards, categorySponsors } from '@/lib/category-sponsors';

const now = new Date('2027-01-02T12:00:00Z');
const base = {
  id: 'sp1',
  category: 'compute.llm',
  startsAt: '2027-01-01T00:00:00Z',
  endsAt: '2027-02-01T00:00:00Z',
  name: 'Example Sponsor',
  description: 'Short approved description.',
  destination: 'https://example.com/',
};

describe('categorySponsorCards', () => {
  it('returns the active sponsor card for its category only', () => {
    const cfg = JSON.stringify([base]);
    expect(categorySponsorCards('compute.llm', now, cfg)).toEqual([
      { id: 'sp1', category: 'compute.llm', name: 'Example Sponsor', description: 'Short approved description.', destination: 'https://example.com/' },
    ]);
    expect(categorySponsorCards('data.web', now, cfg)).toEqual([]);
  });

  it('hides sponsors that have not started, have ended, or lack display fields', () => {
    expect(categorySponsorCards('compute.llm', now, JSON.stringify([{ ...base, startsAt: '2027-01-03T00:00:00Z', endsAt: '2027-02-03T00:00:00Z' }]))).toEqual([]);
    expect(categorySponsorCards('compute.llm', now, JSON.stringify([{ ...base, startsAt: '2026-12-01T00:00:00Z', endsAt: '2027-01-01T00:00:00Z' }]))).toEqual([]);
    const { name, destination, ...noDisplay } = base;
    expect(categorySponsorCards('compute.llm', now, JSON.stringify([noDisplay]))).toEqual([]);
    expect(categorySponsors('compute.llm', now, JSON.stringify([noDisplay]))).toHaveLength(1);
  });

  it('shows at most one sponsor per category, earliest start first', () => {
    const cfg = JSON.stringify([
      { ...base, id: 'later', startsAt: '2027-01-02T00:00:00Z', name: 'Later' },
      { ...base, id: 'earlier', startsAt: '2027-01-01T06:00:00Z', name: 'Earlier' },
    ]);
    expect(categorySponsorCards('compute.llm', now, cfg).map((c) => c.id)).toEqual(['earlier']);
  });

  it('rejects a non-https destination so checkout and display fail closed', () => {
    expect(() => categorySponsorCards('compute.llm', now, JSON.stringify([{ ...base, destination: 'http://example.com/' }]))).toThrow();
  });

  it('returns nothing when no sponsor is configured', () => {
    expect(categorySponsorCards('compute.llm', now, '')).toEqual([]);
  });
});
