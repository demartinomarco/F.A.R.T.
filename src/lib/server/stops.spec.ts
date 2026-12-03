import { describe, expect, it } from 'vitest';
import { popularStops } from '@/stops/popular';
import {
	canonicalPathForStop,
	directoryPlaces,
	geoForStop,
	getStopByAlias,
	getStopByGid,
	getStopBySlug,
	slugForStop,
	stops,
	stopsBySlug,
	stopSlugAliases
} from './stops';

describe('stop slug map', () => {
	it('covers every CSV stop with a unique slug', () => {
		expect(stops).toHaveLength(2095);
		expect(stopsBySlug.size).toBe(stops.length);

		const slugs = stops.map((stop) => slugForStop(stop));
		expect(new Set(slugs).size).toBe(stops.length);
		expect(Math.max(...slugs.map((slug) => slug.length))).toBeLessThanOrEqual(60);
	});

	it('resolves the canonical stop examples', () => {
		expect(getStopBySlug('karlsruhe-kronenplatz')?.gid).toBe('de:08212:80');
		expect(getStopBySlug('karlsruhe-hauptbahnhof')?.gid).toBe('de:08212:90');
		expect(getStopBySlug('karlsruhe-hauptbahnhof-vorplatz')?.gid).toBe('de:08212:89');
	});

	it('keeps the home stop canonical at / and gives other stops their own path', () => {
		const home = getStopByGid('de:08212:89');
		const kronenplatz = getStopByGid('de:08212:80');
		expect(home).toBeDefined();
		expect(kronenplatz).toBeDefined();
		if (!home || !kronenplatz) return;

		expect(canonicalPathForStop(home)).toBe('/');
		expect(canonicalPathForStop(kronenplatz)).toBe('/karlsruhe-kronenplatz');
	});

	it('keeps a checked-in alias for the home stop', () => {
		expect(stopSlugAliases['karlsruhe-hauptbahnhof-vorplatz']).toBe('de:08212:89');
		expect(getStopByAlias('karlsruhe-hauptbahnhof-vorplatz')?.gid).toBe('de:08212:89');
	});

	it('does not resolve unknown slugs or ids', () => {
		expect(getStopBySlug('karlsruhe-does-not-exist')).toBeUndefined();
		expect(getStopByGid('de:08212:999999')).toBeUndefined();
		expect(getStopByAlias('karlsruhe-does-not-exist')).toBeUndefined();
	});
});

describe('stop geography', () => {
	it('parses the CSV coordinates', () => {
		const kronenplatz = getStopByGid('de:08212:80');
		expect(kronenplatz).toBeDefined();
		if (!kronenplatz) return;

		expect(geoForStop(kronenplatz)).toEqual({
			lat: expect.any(Number),
			lon: expect.any(Number)
		});
	});

	it('rejects missing or out-of-range coordinates', () => {
		expect(geoForStop({ gid: 'x', place_name: '', stop_name: '' })).toBeNull();
		expect(geoForStop({ gid: 'x', place_name: '', stop_name: '', lat: '91', lon: '0' })).toBeNull();
		expect(
			geoForStop({ gid: 'x', place_name: '', stop_name: '', lat: '0', lon: '181' })
		).toBeNull();
	});
});

describe('directory', () => {
	it('groups every stop by place exactly once', () => {
		const grouped = directoryPlaces.flatMap((place) => place.stops);

		expect(grouped).toHaveLength(stops.length);
		expect(new Set(grouped.map((stop) => stop.gid)).size).toBe(stops.length);
		expect(new Set(directoryPlaces.map((place) => place.anchor)).size).toBe(directoryPlaces.length);
	});

	it('gives every place a unique anchor and a link to its own section', () => {
		for (const place of directoryPlaces) {
			expect(place.anchor).toMatch(/^ort-[a-z0-9-]+$/);
			expect(place.path).toBe(`/haltestellen#${place.anchor}`);
			expect(
				place.stops.every(
					(stop) => stop.path.startsWith('/') && !stop.path.startsWith('/haltestellen')
				)
			).toBe(true);
		}
	});
});

describe('popular 404 links', () => {
	it('points at real canonical stops', () => {
		for (const stop of popularStops) {
			expect(getStopBySlug(stop.path.slice(1)), stop.path).toBeDefined();
		}
	});
});
