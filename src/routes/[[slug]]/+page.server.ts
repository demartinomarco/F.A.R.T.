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
	modesForStop,
	shortNameForStop,
	slugForStop,
	stationGroupForStop,
	type StationGroupInfo,
	type StopGeo,
	type StopRow
} from '@/server/stops';
import type { StopMode } from '@/stops/metadata';
import { linesForStop } from '@/server/stop-lines';
import { serializeQuery, withQuery } from '@/url-query';

/** Everything the board and `<svelte:head>` need to know about the stop. */
export type StationData = {
	gid: string;
	/** Canonical slug of a stop in the directory. */
	slug: string;
	/** Canonical path (`/` for the home stop); also the search fallback. */
	canonicalPath: string;
	placeName: string;
	stopName: string;
	displayName: string;
	/** German base name used to re-localize live when the locale changes. */
	baseDisplayName: string;
	shortName: string;
	modes: StopMode[];
	group: StationGroupInfo | null;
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

function knownStation(stop: StopRow, locale: 'de' | 'en'): StationData {
	const canonicalPath = canonicalPathForStop(stop);

	return {
		gid: stop.gid,
		slug: slugForStop(stop),
		canonicalPath,
		placeName: stop.place_name,
		stopName: stop.stop_name,
		displayName: displayNameForStop(stop, locale),
		baseDisplayName: displayNameForStop(stop, 'de'),
		shortName: shortNameForStop(stop),
		modes: modesForStop(stop),
		group: stationGroupForStop(stop, locale),
		lines: linesForStop(stop.gid).map((line) => line.name),
		geo: geoForStop(stop)
	};
}

export const load: PageServerLoad = ({ url, params, locals }) => {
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

		return { station: knownStation(stop, locals.locale) };
	}

	// Legacy `/?stationId=…` bookmarks: a known id is consolidated on its
	// canonical URL. An id outside the directory is the same invalid stop
	// reference as an unknown slug, so it gets the same real 404 instead of a
	// second board variant carrying an "ID is invalid" error.
	const requestedId = url.searchParams.get('stationId');
	if (requestedId) {
		const stop = getStopByGid(requestedId);
		if (!stop) error(404, 'Stop not found');

		redirect(301, redirectTarget(canonicalPathForStop(stop), url));
	}

	const homeStop = getStopByGid(DEFAULT_STATION);
	if (!homeStop) {
		error(500, 'Default stop missing');
	}

	return { station: knownStation(homeStop, locals.locale) };
};
