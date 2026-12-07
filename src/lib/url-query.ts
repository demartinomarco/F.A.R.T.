/**
 * Serializes query parameters for the address bar. `:` and `,` are legal
 * unencoded in a query string, so they are un-escaped again to keep URLs like
 * `lines=S1,S4` and legacy `stationId=de:08212:80` readable and bookmarkable.
 */
export function serializeQuery(params: readonly (readonly string[])[]): string {
	const search = new URLSearchParams();

	for (const [key, value] of params) {
		if (key === undefined || value === undefined) continue;
		search.append(key, value);
	}

	return search.toString().replaceAll('%2C', ',').replaceAll('%3A', ':');
}

/**
 * Appends a serialized query string to a path that may already carry one
 * (the legacy unknown-station page keeps its `stationId` in the query).
 */
export function withQuery(path: string, query: string): string {
	if (!query) return path;
	return `${path}${path.includes('?') ? '&' : '?'}${query}`;
}
