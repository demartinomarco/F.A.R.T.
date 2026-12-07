import { describe, it, expect, vi, afterEach } from 'vitest';

// A two-stop CSV in exactly the shape the indexer parses.
const CSV = [
	'gid;place_name;stop_name;lon;lat',
	'de:08212:80;Karlsruhe;Kronenplatz;8.4096;49.0069',
	'de:08212:1;Karlsruhe;Marktplatz;8.4034;49.0095'
].join('\n');

const okResponse = {
	ok: true,
	text: () => Promise.resolve(CSV)
} as Response;

// The module caches the index on purpose; each case needs a fresh instance
// so it starts from the cache state the test describes.
async function freshIndexer() {
	vi.resetModules();
	return import('./indexer');
}

describe('getSearchIndex', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('loads the CSV once and shares one index between concurrent callers', async () => {
		const fetchMock = vi.fn().mockResolvedValue(okResponse);
		vi.stubGlobal('fetch', fetchMock);

		const { getSearchIndex } = await freshIndexer();
		const [first, second] = await Promise.all([getSearchIndex(), getSearchIndex()]);

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(first.stops.map((stop) => stop.gid)).toEqual(['de:08212:80', 'de:08212:1']);
		expect(second).toBe(first);
	});

	it('forgets a failed attempt so the next search retries the CSV', async () => {
		const { getSearchIndex } = await freshIndexer();

		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
		await expect(getSearchIndex()).rejects.toThrow('offline');

		// The same page, back online: caching the rejection would leave every
		// later search facing the same dead promise until a reload.
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse));
		const index = await getSearchIndex();

		expect(index.stops.map((stop) => stop.gid)).toEqual(['de:08212:80', 'de:08212:1']);
		expect(index.haystack).toHaveLength(2);
		expect(index.uf).toBeDefined();
	});

	it('also retries after an error status from the server', async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce({ ok: false, status: 503 } as Response)
			.mockResolvedValue(okResponse);
		vi.stubGlobal('fetch', fetchMock);

		const { getSearchIndex } = await freshIndexer();

		await expect(getSearchIndex()).rejects.toThrow('Could not load stops CSV: 503');
		await expect(getSearchIndex()).resolves.toBeDefined();
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});
