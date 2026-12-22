/**
 * Normalizes user input and indexed stop text the same way so search stays
 * word-order and umlaut independent.
 */
export function expandAbbreviations(value: string): string {
	return value
		.replace(/\bhbf\b/gi, 'hauptbahnhof')
		.replace(/\bbhf\b/gi, 'bahnhof')
		.replace(/\bbf\b/gi, 'bahnhof');
}

export function normalizeSearchText(value: string): string {
	const lower = value
		.toLowerCase()
		.replace(/ä/g, 'ae')
		.replace(/ö/g, 'oe')
		.replace(/ü/g, 'ue')
		.replace(/ß/g, 'ss');

	return expandAbbreviations(lower)
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
		.replace(/\s+/g, ' ');
}

export function sortedTokenKey(normalized: string): string {
	return normalized.split(' ').filter(Boolean).sort().join(' ');
}
