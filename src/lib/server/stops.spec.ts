import { describe, expect, it } from 'vitest';
import {
	canonicalPathForStop,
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
