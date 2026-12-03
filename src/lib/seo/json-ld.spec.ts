import { describe, expect, it } from 'vitest';
import { serializeJsonLd, siteJsonLd, stationPageJsonLd } from './json-ld';

describe('siteJsonLd', () => {
	it('describes the site and its publisher with stable ids', () => {
		const graph = siteJsonLd()['@graph'];

		expect(graph.map((entity) => entity['@type'])).toEqual(['WebSite', 'Organization']);
		expect(graph[0].publisher).toEqual({
			'@id': 'https://fart.somethings.dev/#organization'
		});
		expect(graph[1]['@id']).toBe('https://fart.somethings.dev/#organization');
	});
});

describe('stationPageJsonLd', () => {
	const input = {
		url: 'https://fart.somethings.dev/karlsruhe-kronenplatz',
		title: 'Kronenplatz – Abfahrten live | F.A.R.T.',
		description: 'Live-Abfahrten am Kronenplatz in Karlsruhe.',
		stopName: 'Kronenplatz',
		placeName: 'Karlsruhe',
		gid: 'de:08212:80',
		geo: { lat: 49.009, lon: 8.404 },
		locale: 'de' as const
	};

	it('links a web page to the station entity it describes', () => {
		const graph = stationPageJsonLd(input)['@graph'];

		expect(graph.map((entity) => entity['@type'])).toEqual(['WebPage', 'TransitStation']);
		expect(graph[0]).toMatchObject({
			about: { '@id': 'https://fart.somethings.dev/karlsruhe-kronenplatz#station' },
			isPartOf: { '@id': 'https://fart.somethings.dev/#website' },
			inLanguage: 'de-DE'
		});
		expect(graph[1]).toMatchObject({
			name: 'Kronenplatz',
			identifier: 'de:08212:80',
			address: { addressLocality: 'Karlsruhe' },
			geo: {
				'@type': 'GeoCoordinates',
				latitude: 49.009,
				longitude: 8.404
			}
		});
	});

	it('omits coordinates when the stop has none', () => {
		const graph = stationPageJsonLd({ ...input, geo: null })['@graph'];

		expect(graph[1]).not.toHaveProperty('geo');
	});
});

describe('serializeJsonLd', () => {
	it('escapes a closing script tag from user-visible text', () => {
		const html = serializeJsonLd({ name: '</script><img src=x onerror=alert(1)>' });

		expect(html).not.toContain('</script><img');
		expect(html).toContain('\\u003c/script>');

		const json = html.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
		expect(JSON.parse(json).name).toBe('</script><img src=x onerror=alert(1)>');
	});
});
