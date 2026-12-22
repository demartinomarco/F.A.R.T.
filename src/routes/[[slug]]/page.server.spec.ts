import { describe, expect, it } from 'vitest';
import { isHttpError, isRedirect } from '@sveltejs/kit';
import { load } from './+page.server';

type LoadEvent = Parameters<typeof load>[0];

function event(path: string, slug?: string, locale: 'de' | 'en' = 'de'): LoadEvent {
	return {
		url: new URL(path, 'https://fart.somethings.dev'),
		params: { slug },
		locals: { locale, theme: 'system' }
	} as unknown as LoadEvent;
}

async function run(path: string, slug?: string, locale: 'de' | 'en' = 'de') {
	try {
		return { data: await load(event(path, slug, locale)) };
	} catch (thrown) {
		return { thrown };
	}
}

async function expectRedirect(path: string, location: string, slug?: string) {
	const result = await run(path, slug);

	expect(isRedirect(result.thrown), `${path} did not redirect`).toBe(true);
	if (!isRedirect(result.thrown)) return;

	expect(result.thrown.status).toBe(301);
	expect(result.thrown.location).toBe(location);
}

describe('stop route load', () => {
	it('serves the home stop at / and keeps it canonical there', async () => {
		const { data } = await run('/');

		expect(data?.station.gid).toBe('de:08212:89');
		expect(data?.station.displayName).toBe('Karlsruhe Hauptbahnhof (Vorplatz)');
		expect(data?.station.canonicalPath).toBe('/');
	});

	it('serves renamed canonical paths and redirects old slugs in one hop', async () => {
		const durlach = await run('/karlsruhe-durlach', 'karlsruhe-durlach');
		expect(durlach.data?.station.gid).toBe('de:08212:801');

		await expectRedirect(
			'/durlach-karlsruhe-durlach?eventType=arr&lines=S4&limit=20',
			'/karlsruhe-durlach?eventType=arr&lines=S4&limit=20',
			'durlach-karlsruhe-durlach'
		);
		await expectRedirect('/karlsruhe-westbahnhof', '/karlsruhe-west-bus', 'karlsruhe-westbahnhof');
		await expectRedirect('/karlsruhe-hbf', '/karlsruhe-hauptbahnhof', 'karlsruhe-hbf');
		await expectRedirect('/groetzingen-bahnhof', '/groetzingen', 'groetzingen-bahnhof');

		const westBus = await run('/karlsruhe-west-bus', 'karlsruhe-west-bus');
		expect(westBus.data?.station.gid).toBe('de:08212:6005');
	});

	it('returns the curated station group and modes for the home stop', async () => {
		const { data } = await run('/');
		expect(data?.station.group?.name).toBe('Karlsruhe Hauptbahnhof');
		expect(data?.station.group?.members.map((member: { gid: string }) => member.gid)).toEqual([
			'de:08212:90',
			'de:08212:89',
			'de:08212:88'
		]);
		expect(data?.station.group?.members.map((member: { path: string }) => member.path)).toEqual([
			'/karlsruhe-hauptbahnhof',
			'/',
			'/karlsruhe-hauptbahnhof-sued'
		]);
		expect(data?.station.modes).toEqual(['sbahn', 'tram', 'bus']);
	});

	it('returns group siblings for a grouped stop and none for standalone stops', async () => {
		const durlach = await run('/durlach-bahnhof', 'durlach-bahnhof');
		expect(
			durlach.data?.station.group?.members.map((member: { gid: string }) => member.gid)
		).toEqual(['de:08212:801', 'de:08212:802']);

		const kronenplatz = await run('/karlsruhe-kronenplatz', 'karlsruhe-kronenplatz');
		expect(kronenplatz.data?.station.group?.name).toBe('Karlsruhe Kronenplatz');

		const grötzingen = await run('/groetzingen', 'groetzingen');
		expect(grötzingen.data?.station.group).toBeNull();
	});

	it('localizes curated generic words in display names for English', async () => {
		const result = await run('/karlsruhe-kronenplatz', 'karlsruhe-kronenplatz', 'en');
		expect(result.data?.station.displayName).toBe('Kronenplatz (Surface), Karlsruhe');
		expect(result.data?.station.baseDisplayName).toBe('Kronenplatz (Oberfläche), Karlsruhe');
		const home = await run('/', undefined, 'en');
		expect(home.data?.station.displayName).toBe('Karlsruhe Central station (Forecourt)');
	});

	it('301s a known legacy station id to its slug', async () => {
		await expectRedirect('/?stationId=de:08212:80', '/karlsruhe-kronenplatz');
	});

	it('preserves the view while consolidating a legacy URL', async () => {
		await expectRedirect(
			'/?stationId=de:08212:80&eventType=arr&lines=2,5&limit=20',
			'/karlsruhe-kronenplatz?eventType=arr&lines=2,5&limit=20'
		);
	});

	it('drops the default eventType from legacy redirects', async () => {
		await expectRedirect(
			'/?stationId=de:08212:80&eventType=dep&lines=2',
			'/karlsruhe-kronenplatz?lines=2'
		);
	});

	it('301s the home stop id to /, filters and all', async () => {
		await expectRedirect('/?stationId=de:08212:89', '/');
		await expectRedirect(
			'/?stationId=de:08212:89&eventType=arr&limit=50',
			'/?eventType=arr&limit=50'
		);
	});

	it('301s the generated home-stop slug to /', async () => {
		await expectRedirect(
			'/karlsruhe-hauptbahnhof-vorplatz',
			'/',
			'karlsruhe-hauptbahnhof-vorplatz'
		);
	});

	it('serves a slug page and returns the stop identity', async () => {
		const { data } = await run('/karlsruhe-kronenplatz', 'karlsruhe-kronenplatz');

		expect(data?.station.gid).toBe('de:08212:80');
		expect(data?.station.stopName).toBe('Kronenplatz');
		expect(data?.station.canonicalPath).toBe('/karlsruhe-kronenplatz');
		expect(data?.station.lines).toContain('S2');
	});

	it('adds coordinates for the station structured data', async () => {
		const { data } = await run('/karlsruhe-kronenplatz', 'karlsruhe-kronenplatz');

		expect(data?.station.geo).toEqual({ lat: expect.any(Number), lon: expect.any(Number) });
	});

	it('404s an unknown slug', async () => {
		const result = await run('/karlsruhe-does-not-exist', 'karlsruhe-does-not-exist');

		expect(isHttpError(result.thrown)).toBe(true);
		if (isHttpError(result.thrown)) {
			expect(result.thrown.status).toBe(404);
		}
	});

	it('404s an unknown legacy station id like an unknown slug', async () => {
		for (const id of ['de:08212:999999', 'foo', '<script>']) {
			const result = await run(`/?stationId=${encodeURIComponent(id)}`);

			expect(isHttpError(result.thrown), `${id} did not 404`).toBe(true);
			if (isHttpError(result.thrown)) expect(result.thrown.status).toBe(404);
		}
	});

	it('lets a slug path win over a stale stationId parameter', async () => {
		const { data } = await run(
			'/karlsruhe-kronenplatz?stationId=de:08212:90',
			'karlsruhe-kronenplatz'
		);

		expect(data?.station.gid).toBe('de:08212:80');
	});
});
