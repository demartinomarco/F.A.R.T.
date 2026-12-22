import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SearchResult } from '@/stops-search/types';

vi.mock('@/stops-search', () => ({
	searchStops: vi.fn(async (): Promise<SearchResult[]> => [])
}));

import { searchStops } from '@/stops-search';
import { fetchDefaultStops, getSelectedStopItem } from './search-bar';

const kronenplatz: SearchResult = {
	type: 'stop',
	value: 'de:08212:80',
	label: 'Kronenplatz (Karlsruhe)',
	shortLabel: 'Kronenplatz',
	placeName: 'Karlsruhe',
	stopName: 'Kronenplatz',
	slug: 'karlsruhe-kronenplatz',
	path: '/karlsruhe-kronenplatz',
	modes: ['tram']
};

const marktplatz: SearchResult = {
	type: 'stop',
	value: 'de:08212:83',
	label: 'Marktplatz (Karlsruhe)',
	shortLabel: 'Marktplatz',
	placeName: 'Karlsruhe',
	stopName: 'Marktplatz',
	slug: 'karlsruhe-marktplatz',
	path: '/karlsruhe-marktplatz',
	modes: ['tram']
};

const location = { lat: 49.0069, lon: 8.4037 };

beforeEach(() => {
	vi.mocked(searchStops).mockReset();
	vi.mocked(searchStops).mockResolvedValue([kronenplatz, marktplatz]);
});

describe('getSelectedStopItem', () => {
	it('has no item for an unnamed selected stop', () => {
		expect(getSelectedStopItem('', '', '/')).toBeNull();
		expect(getSelectedStopItem('de:08212:9999999', '', '/?stationId=de:08212:9999999')).toBeNull();
		expect(getSelectedStopItem('de:08212:9999999', '   ', '/')).toBeNull();
	});

	it('keeps a named selected stop so it stays selectable in the results', () => {
		expect(getSelectedStopItem('de:08212:80', kronenplatz.label, kronenplatz.path)).toEqual({
			type: 'stop',
			value: 'de:08212:80',
			label: kronenplatz.label,
			shortLabel: kronenplatz.label,
			placeName: '',
			stopName: '',
			slug: '',
			path: '/karlsruhe-kronenplatz',
			modes: []
		});
	});
});

describe('fetchDefaultStops', () => {
	it('returns no blank row for an unnamed selected stop without location', async () => {
		await expect(
			fetchDefaultStops('de:08212:9999999', '', undefined, '/?stationId=de:08212:9999999')
		).resolves.toEqual([]);
	});

	it('returns only the nearest stops for an unnamed selected stop with location', async () => {
		await expect(
			fetchDefaultStops('de:08212:9999999', '', location, '/?stationId=de:08212:9999999')
		).resolves.toEqual([kronenplatz, marktplatz]);
		expect(searchStops).toHaveBeenCalledWith('', location);
	});

	it('pins a named selected stop and drops it from the nearest list', async () => {
		const sameStop = {
			...kronenplatz,
			value: 'de:08212:89',
			label: 'Hauptbahnhof (Vorplatz)',
			shortLabel: 'Hauptbahnhof (Vorplatz)'
		};
		vi.mocked(searchStops).mockResolvedValueOnce([sameStop, marktplatz]);

		await expect(fetchDefaultStops('de:08212:89', sameStop.label, location, '/')).resolves.toEqual([
			{
				type: 'stop',
				value: 'de:08212:89',
				label: sameStop.label,
				shortLabel: sameStop.label,
				placeName: '',
				stopName: '',
				slug: '',
				path: '/',
				modes: []
			},
			marktplatz
		]);
	});
});
