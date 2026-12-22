import { parse } from 'csv-parse/sync';

import stopsCsv from '$lib/assets/kvv_stops.csv?raw';
import stopSlugAliasesJson from '$lib/assets/stop-slug-aliases.json';
import { DEFAULT_STATION } from '@/stops/constants';
import { getTranslations, type Locale } from '$lib/i18n';
import { localizeStopDisplayName } from '@/stops/labels';
import {
	displayNameOverrideForGid,
	groupForGid,
	modesForGid,
	shortNameForGid,
	slugOverrides,
	type StopMode
} from '@/stops/metadata';
import {
	assignStopSlugs,
	directoryPathForPlace,
	formatStopDisplayName,
	pathForStop,
	placeAnchorId
} from '@/stops/slug';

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
const stopSlugs = assignStopSlugs(stops, slugOverrides());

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

export function displayNameForStop(stop: StopRow, locale: Locale = 'de'): string {
	const raw =
		displayNameOverrideForGid(stop.gid) ?? formatStopDisplayName(stop.place_name, stop.stop_name);
	return localizeStopDisplayName(raw, getTranslations(locale).stopNames);
}

export function shortNameForStop(stop: StopRow): string {
	return shortNameForGid(stop.gid, stop.stop_name || stop.place_name);
}

export function modesForStop(stop: StopRow): StopMode[] {
	return modesForGid(stop.gid);
}

export type StationGroupMember = {
	gid: string;
	displayName: string;
	shortName: string;
	modes: StopMode[];
	path: string;
	slug: string;
};

export type StationGroupInfo = {
	id: string;
	name: string;
	primary: string;
	members: StationGroupMember[];
};

export function stationGroupForStop(stop: StopRow, locale: Locale = 'de'): StationGroupInfo | null {
	const group = groupForGid(stop.gid);
	if (!group) return null;

	const members = group.members
		.map((gid) => getStopByGid(gid))
		.filter((member): member is StopRow => member !== undefined)
		.map((member) => ({
			gid: member.gid,
			displayName: displayNameForStop(member, locale),
			shortName: shortNameForStop(member),
			modes: modesForStop(member),
			path: canonicalPathForStop(member),
			slug: slugForStop(member)
		}));

	if (members.length < 2) return null;

	return { id: group.id, name: group.name, primary: group.primary, members };
}

export type StopGeo = {
	lat: number;
	lon: number;
};

/** Parsed CSV coordinates, or null when a row is missing/invalid. */
export function geoForStop(stop: StopRow): StopGeo | null {
	const lat = Number(stop.lat);
	const lon = Number(stop.lon);

	if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
	if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;

	return { lat, lon };
}

export type DirectoryStop = {
	gid: string;
	displayName: string;
	path: string;
};

export type DirectoryPlace = {
	name: string;
	anchor: string;
	path: string;
	stops: DirectoryStop[];
};

function compareNames(a: string, b: string): number {
	return a.localeCompare(b, 'de', { numeric: true, sensitivity: 'base' });
}

/**
 * The complete directory, grouped by place and sorted once at startup. The
 * directory page is deliberately a plain server-rendered list: it is the
 * crawl path that makes every stop reachable without JavaScript.
 */
export function directoryPlacesForLocale(locale: Locale = 'de'): DirectoryPlace[] {
	const groups = new Map<string, DirectoryStop[]>();

	for (const stop of stops) {
		const group = groups.get(stop.place_name) ?? [];
		group.push({
			gid: stop.gid,
			displayName: displayNameForStop(stop, locale),
			path: canonicalPathForStop(stop)
		});
		groups.set(stop.place_name, group);
	}

	return [...groups.entries()]
		.sort(([a], [b]) => compareNames(a, b))
		.map(([name, placeStops]) => ({
			name,
			anchor: placeAnchorId(name),
			path: directoryPathForPlace(name),
			stops: placeStops.sort((a, b) => compareNames(a.displayName, b.displayName))
		}));
}

export const directoryPlaces: DirectoryPlace[] = directoryPlacesForLocale('de');

export { DEFAULT_STATION };
