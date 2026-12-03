import { SITE_URL } from '@/site';

/** The languages the site itself renders; the indexed default is German. */
export type JsonLdLocale = 'de' | 'en';

const WEBSITE_ID = `${SITE_URL}/#website`;
const ORGANIZATION_ID = `${SITE_URL}/#organization`;

function languageTag(locale: JsonLdLocale): string {
	return locale === 'de' ? 'de-DE' : 'en-GB';
}

/**
 * Site-wide entities. One graph per page is enough: `WebPage` and the station
 * entity on stop pages refer to these ids instead of repeating the site name
 * and publisher in every block.
 */
export function siteJsonLd() {
	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'WebSite',
				'@id': WEBSITE_ID,
				url: `${SITE_URL}/`,
				name: 'F.A.R.T.',
				alternateName: 'Finally A Reliable Timetable',
				inLanguage: 'de',
				publisher: { '@id': ORGANIZATION_ID }
			},
			{
				'@type': 'Organization',
				'@id': ORGANIZATION_ID,
				name: 'F.A.R.T.',
				url: `${SITE_URL}/`,
				sameAs: ['https://github.com/demartinomarco/F.A.R.T.']
			}
		]
	};
}

export type StationPageJsonLdInput = {
	url: string;
	title: string;
	description: string;
	stopName: string;
	placeName: string;
	gid: string;
	geo: { lat: number; lon: number } | null;
	locale: JsonLdLocale;
};

/**
 * The stop page as a `WebPage` plus the transit station it describes. No
 * departure data is marked up: Google has no rich result for live boards, and
 * stale times in structured data would be worse than none.
 */
export function stationPageJsonLd(input: StationPageJsonLdInput) {
	const pageId = `${input.url}#webpage`;
	const stationId = `${input.url}#station`;

	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'WebPage',
				'@id': pageId,
				url: input.url,
				name: input.title,
				description: input.description,
				inLanguage: languageTag(input.locale),
				isPartOf: { '@id': WEBSITE_ID },
				about: { '@id': stationId }
			},
			{
				'@type': 'TransitStation',
				'@id': stationId,
				name: input.stopName,
				identifier: input.gid,
				address: {
					'@type': 'PostalAddress',
					addressLocality: input.placeName,
					addressCountry: 'DE'
				},
				...(input.geo
					? {
							geo: {
								'@type': 'GeoCoordinates',
								latitude: input.geo.lat,
								longitude: input.geo.lon
							}
						}
					: {})
			}
		]
	};
}

/**
 * A JSON-LD document as the markup for a `<script>` tag.
 *
 * `<` is escaped because a stop name could otherwise contain `</script>` and
 * close the tag early. JSON allows the `\u003c` escape, so the parsed data is
 * unchanged.
 */
export function serializeJsonLd(data: unknown): string {
	return `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;
}
