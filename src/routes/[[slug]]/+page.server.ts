import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import {
	DEFAULT_STATION,
	canonicalPathForStop,
	displayNameForStop,
	geoForStop,
	getStopByAlias,
	getStopByGid,
	getStopBySlug,
	slugForStop,
	type StopGeo,
	type StopRow
} from '@/server/stops';
import { linesForStop } from '@/server/stop-lines';
import { serializeQuery, withQuery } from '@/url-query';

/** Everything the board and `<svelte:head>` need to know about the stop. */
export type StationData = {
	gid: string;
	known: boolean;
	/** Canonical slug, or null for a legacy station id that is not in the CSV. */
	slug: string | null;
	/** Canonical path (`/` for the home stop), or null when the stop is unknown. */
	canonicalPath: string | null;
	/** The path the board is currently served at; also the search fallback. */
	boardPath: string;
	placeName: string;
	stopName: string;
	displayName: string;
	lines: string[];
	geo: StopGeo | null;
};

/**
 * Preserves the parts of a legacy `?stationId` URL that change the view, so a
 * bookmark restores exactly what its owner saved. `eventType=dep` is the
 * default and stays out of every generated URL; unknown parameters are dropped.
 */
function redirectTarget(path: string, url: URL): string {
	const params: string[][] = [];
	const eventType = url.searchParams.get('eventType');
	const lines = url.searchParams.get('lines');
	const limit = url.searchParams.get('limit');

	if (eventType === 'arr') params.push(['eventType', 'arr']);
	if (lines) params.push(['lines', lines]);
	if (limit) params.push(['limit', limit]);

	return withQuery(path, serializeQuery(params));
}

function knownStation(stop: StopRow): StationData {
	const canonicalPath = canonicalPathForStop(stop);

	return {
		gid: stop.gid,
		known: true,
		slug: slugForStop(stop),
		canonicalPath,
		boardPath: canonicalPath,
		placeName: stop.place_name,
		stopName: stop.stop_name,
		displayName: displayNameForStop(stop),
		lines: linesForStop(stop.gid).map((line) => line.name),
		geo: geoForStop(stop)
	};
}

function legacyStation(gid: string): StationData {
	return {
		gid,
		known: false,
		slug: null,
		canonicalPath: null,
		boardPath: `/?${serializeQuery([['stationId', gid]])}`,
		placeName: '',
		stopName: '',
		displayName: '',
		lines: [],
		geo: null
	};
}

export const load: PageServerLoad = ({ url, params }) => {
	// A slug path is authoritative. This also makes `/karlsruhe-hauptbahnhof-
	// vorplatz` a 301 to `/` and resolves checked-in aliases after a rename.
	if (params.slug) {
		const stop = getStopBySlug(params.slug) ?? getStopByAlias(params.slug);

		if (!stop) {
			error(404, 'Stop not found');
		}

		const canonicalPath = canonicalPathForStop(stop);
		if (canonicalPath !== `/${params.slug}`) {
			redirect(301, redirectTarget(canonicalPath, url));
		}

		return { station: knownStation(stop) };
	}

	// Legacy `/?stationId=…` bookmarks: consolidate every known stop on its
	// canonical URL. Unknown (but still valid) ids keep working below.
	const requestedId = url.searchParams.get('stationId');
	if (requestedId) {
		const stop = getStopByGid(requestedId);

		if (stop) {
			redirect(301, redirectTarget(canonicalPathForStop(stop), url));
		}

		return { station: legacyStation(requestedId) };
	}

	const homeStop = getStopByGid(DEFAULT_STATION);
	if (!homeStop) {
		error(500, 'Default stop missing');
	}

	return { station: knownStation(homeStop) };
};
