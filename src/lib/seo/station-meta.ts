import { interpolate, type Translations } from '$lib/i18n';

/** The subset of page data the station metadata needs. */
export type StationMetaInput = {
	known: boolean;
	isRoot: boolean;
	stopName: string;
	placeName: string;
	displayName: string;
	lines: readonly string[];
	eventType: 'dep' | 'arr';
	translations: Translations['page'];
};

// Long enough to stay useful in a search result, short enough that Google does
// not rewrite the snippet for the common stops.
const MAX_DESCRIPTION_LENGTH = 165;

/**
 * Caps the line list in a meta description. The suffix is translated because
 * German uses "u. a." where English needs "and more".
 */
export function formatLineSummary(
	lines: readonly string[],
	maxLines: number,
	moreTemplate: string
): string {
	const unique: string[] = [];
	const seen = new Set<string>();

	for (const line of lines) {
		const name = line.trim();
		if (!name || seen.has(name)) continue;
		seen.add(name);
		unique.push(name);
	}

	if (unique.length === 0 || maxLines <= 0) return '';

	const shown = unique.slice(0, maxLines);
	const list = shown.join(', ');

	return unique.length > shown.length ? interpolate(moreTemplate, { lines: list }) : list;
}

export function stationTitle(input: StationMetaInput): string {
	const t = input.translations;

	if (!input.known) return t.titleWithoutStation;

	if (input.eventType === 'arr') {
		return input.isRoot
			? t.titleHomeArrivals
			: interpolate(t.titleArrivals, { stationName: input.displayName });
	}

	return input.isRoot
		? t.titleHomeDepartures
		: interpolate(t.titleDepartures, { stationName: input.displayName });
}

export function stationH1(input: StationMetaInput): string {
	const t = input.translations;

	if (!input.known) return t.h1Unknown;

	if (input.eventType === 'arr') {
		return input.isRoot
			? t.h1HomeArrivals
			: interpolate(t.h1Arrivals, { stopName: input.stopName });
	}

	return input.isRoot
		? t.h1HomeDepartures
		: interpolate(t.h1Departures, { stopName: input.stopName });
}

/**
 * Builds a stable, unique meta description. Lines are added while the result
 * fits the length budget; an overlong stop name or line list simply gets fewer
 * lines (or none) instead of a truncated sentence.
 */
export function stationDescription(input: StationMetaInput): string {
	const t = input.translations;

	if (!input.known) return t.metaDescriptionWithoutStation;

	const isArrival = input.eventType === 'arr';

	// Try the full list first, then progressively shorter versions. The last
	// attempt has no lines at all and therefore always fits the common case.
	for (const count of [6, 5, 4, 3, 2, 1, 0]) {
		const lines = formatLineSummary(input.lines, count, t.lineListMore);
		const template = lines
			? isArrival
				? t.metaDescriptionArrivals
				: t.metaDescription
			: isArrival
				? t.metaDescriptionArrivalsNoLines
				: t.metaDescriptionNoLines;

		const description = interpolate(template, {
			stopName: input.stopName,
			placeName: input.placeName,
			lines
		});

		if (description.length <= MAX_DESCRIPTION_LENGTH || count === 0) {
			return description;
		}
	}

	return t.metaDescriptionWithoutStation;
}
