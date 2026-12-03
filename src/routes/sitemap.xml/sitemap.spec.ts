import { describe, expect, it } from 'vitest';
import { GET } from './+server';
import { stops } from '@/server/stops';

describe('GET /sitemap.xml', () => {
	it('lists every canonical stop URL, the home page and about', async () => {
		const response = await GET({} as never);
		const xml = await response.text();

		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toContain('application/xml');
		expect(response.headers.get('cache-control')).toBe('public, max-age=3600');
		expect(xml).toContain('<loc>https://fart.somethings.dev/</loc>');
		expect(xml).toContain('<loc>https://fart.somethings.dev/haltestellen</loc>');
		expect(xml).toContain('<loc>https://fart.somethings.dev/about</loc>');
		expect(xml).toContain('<loc>https://fart.somethings.dev/karlsruhe-kronenplatz</loc>');

		const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
		expect(locations.every((location) => !location.includes('?'))).toBe(true);
		expect(locations.every((location) => !location.includes('stationId'))).toBe(true);
		expect(locations).not.toContain('https://fart.somethings.dev/karlsruhe-hauptbahnhof-vorplatz');

		// `/` is both the home page and the canonical path of the home stop,
		// so only the directory and about are additional entries.
		expect(xml.match(/<url>/g)).toHaveLength(stops.length + 2);
	});
});
