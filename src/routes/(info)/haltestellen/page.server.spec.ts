import { describe, expect, it } from 'vitest';
import type { DirectoryPlace } from '@/server/stops';
import { load } from './+page.server';

type LoadEvent = Parameters<typeof load>[0];
type DirectoryData = { title: string; count: number; places: DirectoryPlace[] };

function event(locale: 'de' | 'en' = 'de'): LoadEvent {
	return {
		locals: { locale, theme: 'system' }
	} as unknown as LoadEvent;
}

async function loadDirectory(locale: 'de' | 'en' = 'de'): Promise<DirectoryData> {
	const data = (await load(event(locale))) as DirectoryData | undefined;
	if (!data) throw new Error('Directory load returned no data');
	return data;
}

describe('GET /haltestellen', () => {
	it('returns every stop grouped by place', async () => {
		const data = await loadDirectory();

		expect(data.title).toBe('Alle Haltestellen');
		expect(data.count).toBe(2095);
		expect(data.places).toHaveLength(333);
		expect(data.places.flatMap((place) => place.stops)).toHaveLength(2095);

		const karlsruhe = data.places.find((place) => place.name === 'Karlsruhe');
		expect(karlsruhe?.stops.some((stop) => stop.path === '/karlsruhe-kronenplatz')).toBe(true);
		expect(
			karlsruhe?.stops.some((stop) => stop.displayName === 'Kronenplatz (Oberfläche), Karlsruhe')
		).toBe(true);
		expect(karlsruhe?.anchor).toBe('ort-karlsruhe');
		expect(karlsruhe?.path).toBe('/haltestellen#ort-karlsruhe');
	});

	it('uses the locale translations', async () => {
		const data = await loadDirectory('en');

		expect(data.title).toBe('All stops');
		const karlsruhe = data.places.find((place) => place.name === 'Karlsruhe');
		expect(
			karlsruhe?.stops.some((stop) => stop.displayName === 'Kronenplatz (Surface), Karlsruhe')
		).toBe(true);
		expect(karlsruhe?.stops.some((stop) => stop.displayName.includes('Oberfläche'))).toBe(false);
	});
});
