import type { Translations } from '$lib/i18n';

const WORD_PATTERN = /[\p{L}\p{N}]+(?:[.-][\p{L}\p{N}]+)*\.?/gu;

function localizeToken(token: string, names: Record<string, string>): string {
	return Object.hasOwn(names, token) ? names[token] : token;
}

/**
 * Generic stop-name descriptors curated in stop-metadata.json are stored in
 * their German form; localize them for the stop switcher and grouped search.
 * Proper names (streets, squares) are left unchanged by the catalogue.
 */
export function localizeStopShortName(
	shortName: string,
	stopNames: Translations['stopNames']
): string {
	const names = stopNames as Record<string, string>;
	return localizeToken(shortName, names);
}

/**
 * Localizes generic words inside a full stop display name, e.g.
 * "Kronenplatz (Oberfläche), Karlsruhe" -> "Kronenplatz (Surface), Karlsruhe".
 */
export function localizeStopDisplayName(
	displayName: string,
	stopNames: Translations['stopNames']
): string {
	const names = stopNames as Record<string, string>;
	return displayName.replace(WORD_PATTERN, (token) => localizeToken(token, names));
}
