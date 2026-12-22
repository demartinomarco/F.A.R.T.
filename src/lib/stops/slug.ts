import { DEFAULT_STATION } from './constants';

/** The minimal stop identity needed to build a URL slug. */
export type StopIdentity = {
	gid: string;
	place_name: string;
	stop_name: string;
};

/**
 * Turns arbitrary stop text into a lowercase ASCII slug.
 *
 * German umlauts are expanded before latinization (`Süd` -> `sued`, not `sud`),
 * because that is how people spell these names when they cannot type them.
 * Everything else that is not a letter or digit becomes a single hyphen.
 */
export function slugify(value: string): string {
	return value
		.toLowerCase()
		.replace(/ä/g, 'ae')
		.replace(/ö/g, 'oe')
		.replace(/ü/g, 'ue')
		.replace(/ß/g, 'ss')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

/**
 * Builds the canonical slug for a stop: place + stop, unless the stop name
 * already starts with the place, in which case repeating it would make the URL
 * longer without making it more precise.
 *
 * Examples:
 * - Karlsruhe / Kronenplatz -> `karlsruhe-kronenplatz`
 * - Heilbronn / Heilbronn Hauptbahnhof -> `heilbronn-hauptbahnhof`
 * - Karlsruhe / Hauptbahnhof (Vorplatz) -> `karlsruhe-hauptbahnhof-vorplatz`
 */
export function buildStopSlug(placeName: string, stopName: string): string {
	const place = slugify(placeName);
	const stop = slugify(stopName);

	if (place && (stop === place || stop.startsWith(`${place}-`))) {
		return stop;
	}

	return [place, stop].filter(Boolean).join('-');
}

/**
 * Assigns every stop a unique slug, adding a deterministic `-2`, `-3`, ...
 * suffix if two stops would otherwise collide. CSV order is stable, so the
 * result is stable across builds; the suffix only protects against a future
 * CSV update introducing a duplicate.
 */
export function assignStopSlugs(
	stops: readonly StopIdentity[],
	overrides: Readonly<Record<string, string>> = {}
): Map<string, string> {
	const used = new Set<string>();
	const slugs = new Map<string, string>();

	for (const stop of stops) {
		const override = Object.hasOwn(overrides, stop.gid) ? overrides[stop.gid] : undefined;
		const base =
			override || buildStopSlug(stop.place_name, stop.stop_name) || `stop-${slugify(stop.gid)}`;
		let slug = base;
		let suffix = 2;

		while (used.has(slug)) {
			slug = `${base}-${suffix}`;
			suffix++;
		}

		used.add(slug);
		slugs.set(stop.gid, slug);
	}

	return slugs;
}

/**
 * Human-readable stop identity for titles, search results and the board.
 *
 * A parenthetical stop name already carries its own qualifier, so the place is
 * appended with a comma instead of a second pair of parentheses:
 * `Hauptbahnhof (Vorplatz), Karlsruhe` instead of
 * `Hauptbahnhof (Vorplatz) (Karlsruhe)`.
 */
export function formatStopDisplayName(placeName: string, stopName: string): string {
	const place = placeName.trim();
	const stop = stopName.trim();

	if (!place) return stop;
	if (!stop) return place;

	const normalizedPlace = place.toLocaleLowerCase('de-DE');
	const normalizedStop = stop.toLocaleLowerCase('de-DE');

	if (
		normalizedStop === normalizedPlace ||
		normalizedStop.startsWith(`${normalizedPlace} `) ||
		normalizedStop.startsWith(`${normalizedPlace}-`)
	) {
		return stop;
	}

	return stop.includes('(') ? `${stop}, ${place}` : `${stop} (${place})`;
}

/**
 * The path a stop is served at. The home stop remains `/`; every other stop is
 * served at its slug.
 */
export function pathForStop(gid: string, slug: string): string {
	return gid === DEFAULT_STATION ? '/' : `/${slug}`;
}

/** The one crawlable directory of every stop. */
export const STOPS_DIRECTORY_PATH = '/haltestellen';

/**
 * Anchor for one place inside the directory. The `ort-` prefix keeps it
 * distinct from the page's own ids and from a future stop anchor.
 */
export function placeAnchorId(placeName: string): string {
	return `ort-${slugify(placeName)}`;
}

/** Absolute path to one place section in the directory. */
export function directoryPathForPlace(placeName: string): string {
	return `${STOPS_DIRECTORY_PATH}#${placeAnchorId(placeName)}`;
}
