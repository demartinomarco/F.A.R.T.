import uFuzzy from '@leeoniya/ufuzzy';
import stopsCsvUrl from '$lib/assets/kvv_stops.csv?url';
import {
	aliasesForGid,
	displayNameOverrideForGid,
	groupIdForGid,
	groupAliasesForGid,
	importanceForGid,
	metadataForGid,
	modesForGid,
	shortNameForGid,
	slugOverrides
} from '@/stops/metadata';
import { assignStopSlugs, formatStopDisplayName } from '@/stops/slug';
import { localizeStopDisplayName } from '@/stops/labels';
import english from '$lib/i18n/english.json';
import { normalizeSearchText } from './text';
import type { IndexedStop, StopRow } from './types';

export type SearchIndex = {
	stops: IndexedStop[];
	byGid: Map<string, IndexedStop>;
	haystack: string[];
	uf: uFuzzy;
};

let indexPromise: Promise<SearchIndex> | undefined;

function parseStopsCsv(csv: string): StopRow[] {
	const [header, ...lines] = csv.trim().split(/\r?\n/);
	const keys = header.split(';');

	const stops = lines.map((line) => {
		const cols = line.split(';');
		const row = Object.fromEntries(keys.map((k, i) => [k, cols[i] ?? '']));
		const gid = row.gid;
		const metadata = metadataForGid(gid);
		const stopName = row.stop_name;
		const placeName = row.place_name;

		return {
			gid,
			place_name: placeName,
			stop_name: stopName,
			lon: Number(row.lon),
			lat: Number(row.lat),
			slug: '',
			displayName: displayNameOverrideForGid(gid) ?? formatStopDisplayName(placeName, stopName),
			shortName: shortNameForGid(gid, stopName || placeName),
			modes: modesForGid(gid),
			aliases: aliasesForGid(gid),
			group: groupIdForGid(gid),
			groupOrder: metadata?.groupOrder,
			importance: importanceForGid(gid)
		};
	});

	// Same assignment as the server route, including the curated slug overrides
	// and collision suffix, so a search result always links to the URL the
	// server serves.
	const slugs = assignStopSlugs(stops, slugOverrides());

	return stops.map((stop) => ({ ...stop, slug: slugs.get(stop.gid) ?? stop.gid }));
}

function buildIndexedStop(stop: StopRow): IndexedStop {
	const germanNames = [
		stop.displayName,
		stop.stop_name,
		...stop.aliases,
		stop.place_name ? `${stop.place_name} ${stop.displayName}` : stop.displayName,
		stop.place_name && stop.stop_name ? `${stop.stop_name} ${stop.place_name}` : stop.stop_name,
		stop.place_name && stop.displayName
			? `${stop.displayName} ${stop.place_name}`
			: stop.displayName,
		...groupAliasesForGid(stop.gid)
	];
	// The UI localizes generic stop words, so index the same English labels
	// users see and may paste back into the search bar.
	const humanNames = [
		...germanNames,
		...germanNames.map((name) => localizeStopDisplayName(name, english.stopNames))
	];

	const normalizedNames = Array.from(
		new Set(humanNames.map((name) => normalizeSearchText(name)).filter(Boolean))
	);

	return {
		...stop,
		normalizedNames,
		normalizedPlace: normalizeSearchText(stop.place_name)
	};
}

function buildHaystack(stop: IndexedStop): string {
	return stop.normalizedNames.join(' | ');
}

async function loadSearchIndex(): Promise<SearchIndex> {
	const res = await fetch(stopsCsvUrl);
	if (!res.ok) throw new Error(`Could not load stops CSV: ${res.status}`);

	const csv = await res.text();
	const rawStops = parseStopsCsv(csv);
	const stops = rawStops.map(buildIndexedStop);
	const haystack = stops.map(buildHaystack);

	const uf = new uFuzzy({
		alpha: 'a-z',
		intraMode: 1,
		intraIns: 1
	});

	return {
		stops,
		byGid: new Map(stops.map((stop) => [stop.gid, stop])),
		haystack,
		uf
	};
}

/**
 * The index is built once for the page's lifetime — a failed attempt excepted.
 * Caching the rejection would poison every later search with the same dead
 * promise (the search bar keeps the failed fetch's error from each keystroke,
 * but nothing would ever fetch again), so a failed attempt drops out of the
 * cache and the next search retries the CSV.
 */
export function getSearchIndex(): Promise<SearchIndex> {
	if (!indexPromise) {
		const attempt = loadSearchIndex().catch((error) => {
			if (indexPromise === attempt) indexPromise = undefined;
			throw error;
		});
		indexPromise = attempt;
	}

	return indexPromise;
}
