import { parse } from 'csv-parse/sync';

import stopsCsv from '$lib/assets/kvv_stops.csv?raw';
import stopSlugAliasesJson from '$lib/assets/stop-slug-aliases.json';
import { DEFAULT_STATION } from '@/stops/constants';
import { assignStopSlugs, formatStopDisplayName, pathForStop } from '@/stops/slug';

export type StopRow = {
	gid: string;
	place_name: string;
	stop_name: string;
	lon?: string;
	lat?: string;
};

export const stops: StopRow[] = parse(stopsCsv, {
	delimiter: ';',
	columns: true,
	skip_empty_lines: true,
	trim: true
});

export const stopsIdNameMap = new Map<string, StopRow>(stops.map((s) => [s.gid, s]));

// Built from the same CSV the search index uses, so a stop's URL, search result
// and server-rendered identity cannot drift apart.
const stopSlugs = assignStopSlugs(stops);

export const stopsBySlug = new Map<string, StopRow>(stops.map((stop) => [slugForStop(stop), stop]));

/**
 * Historical slugs that must keep working after a stop is renamed in the CSV.
 *
 * The current slug map is built from the CSV; this checked-in map is the
 * long-term memory. When a CSV update changes a generated slug, add the old
 * slug here (old slug -> KVV gid) instead of losing the accumulated ranking to
 * a 404. `karlsruhe-hauptbahnhof-vorplatz` is listed explicitly because that
 * stop is served at `/`, not at its generated slug.
 */
export const stopSlugAliases: Readonly<Record<string, string>> = stopSlugAliasesJson;

export function getStopByGid(gid: string): StopRow | undefined {
	return stopsIdNameMap.get(gid);
}

export function getStopBySlug(slug: string): StopRow | undefined {
	return stopsBySlug.get(slug);
}

export function getStopByAlias(slug: string): StopRow | undefined {
	if (!Object.hasOwn(stopSlugAliases, slug)) return undefined;
	return stopsIdNameMap.get(stopSlugAliases[slug]);
}

export function slugForStop(stop: StopRow): string {
	const slug = stopSlugs.get(stop.gid);
	if (!slug) throw new Error(`No slug generated for stop ${stop.gid}`);
	return slug;
}

export function canonicalPathForStop(stop: StopRow): string {
	return pathForStop(stop.gid, slugForStop(stop));
}

export function displayNameForStop(stop: StopRow): string {
	return formatStopDisplayName(stop.place_name, stop.stop_name);
}

export { DEFAULT_STATION };
