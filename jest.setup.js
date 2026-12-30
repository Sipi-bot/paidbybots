// Existing probe tests mock HTTP and use fictional hostnames.
// Keep DNS offline by default; individual tests can override dns.promises.lookup.
jest.mock('node:dns/promises', () => {
  const actual = jest.requireActual('node:dns/promises');
  const mocked = {
    ...actual,
    lookup: jest.fn(async (_hostname, options) =>
      options && options.all
        ? [{ address: '93.184.216.34', family: 4 }]
        : { address: '93.184.216.34', family: 4 }
    ),
  };
  return { __esModule: true, default: mocked, ...mocked };
});
