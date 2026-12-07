import { describe, expect, it } from 'vitest';
import { isHttpError, isRedirect } from '@sveltejs/kit';
import { load } from './+page.server';

type LoadEvent = Parameters<typeof load>[0];

function event(path: string, slug?: string): LoadEvent {
	return {
		url: new URL(path, 'https://fart.somethings.dev'),
		params: { slug },
		locals: { locale: 'de', theme: 'system' }
	} as unknown as LoadEvent;
}

async function run(path: string, slug?: string) {
	try {
		return { data: await load(event(path, slug)) };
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
		expect(data?.station.known).toBe(true);
		expect(data?.station.displayName).toBe('Hauptbahnhof (Vorplatz), Karlsruhe');
		expect(data?.station.canonicalPath).toBe('/');
		expect(data?.station.boardPath).toBe('/');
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

	it('keeps an unknown legacy station id working but non-canonical', async () => {
		const { data } = await run('/?stationId=de:08212:999999');

		expect(data?.station.gid).toBe('de:08212:999999');
		expect(data?.station.known).toBe(false);
		expect(data?.station.canonicalPath).toBeNull();
		expect(data?.station.boardPath).toBe('/?stationId=de:08212:999999');
	});

	it('lets a slug path win over a stale stationId parameter', async () => {
		const { data } = await run(
			'/karlsruhe-kronenplatz?stationId=de:08212:90',
			'karlsruhe-kronenplatz'
		);

		expect(data?.station.gid).toBe('de:08212:80');
	});
});
