import type { PageLoad } from './$types';
import { get } from 'svelte/store';
import { translations } from '$lib/i18n';
import { clampLimit, DEFAULT_LIMIT, parseLimitParam } from '@/limit-param';
import { normalizeLines, parseLinesParam } from '@/lines-param';
import { isBusLike } from '@/kvv-trias/vehicle';
import { PlatformType, isApiEnvelope } from '@/kvv-trias/types';
import type {
	StationDepartures,
	PlatformDepartures,
	Departure,
	LineOption
} from '@/kvv-trias/types';
import { wireToStationDepartures, type WireStationDepartures } from '@/kvv-trias/wire';

const DEFAULT_STATION = 'de:08212:89';

export type UiModel = {
	stationId: string;
	eventType: 'dep' | 'arr';
	item: StationDepartures | null;
	error: { code: string; message: string } | null;
};

export const load: PageLoad = async ({ url, fetch }) => {
	const stationId = url.searchParams.get('stationId') ?? DEFAULT_STATION;
	const eventType = url.searchParams.get('eventType') === 'arr' ? 'arr' : 'dep';

	// The static line list is fetched per stop (GET /api/stop-lines) so the
	// full stop -> lines dataset stays out of the client bundle. A failure
	// here is not fatal: the filter just degrades to the live lines.
	//
	// The selected lines are passed to GET /api/departures so TRIAS only
	// returns the selected lines server-side; the client-side display filter
	// stays as a safety net (and as the fallback when the server cannot
	// resolve a selection). Later selections are shallow-routed with
	// `replaceState` and refetched by an effect (see +page.svelte) to keep
	// bookmarks working.
	//
	// The limit is parsed through the shared module, so a malicious or stale
	// bookmark (`limit=9999`, `limit=<script>`) can never reach the API: the
	// page only ever works with a bounded number (the sidebar input shows
	// that, and every URL rewrite normalises it).
	const lines = parseLinesParam(url.searchParams);
	const limit = parseLimitParam(url.searchParams);
	const [model, stationLines] = await Promise.all([
		_fetchDepartures(fetch, stationId, eventType, lines, limit),
		_fetchStopLines(fetch, stationId)
	]);

	return { model, lines, limit, stationLines };
};

// Fetches the static lines serving one stop from /api/stop-lines. Never
// throws — an unavailable or malformed response simply means "no static
// lines", leaving the filter to the live departures.
export async function _fetchStopLines(
	fetchFn: typeof fetch,
	stationId: string
): Promise<LineOption[]> {
	try {
		const res = await fetchFn(`/api/stop-lines?stationId=${encodeURIComponent(stationId)}`);
		if (!res.ok) return [];

		const json: unknown = await res.json();
		if (!isApiEnvelope<{ lines?: unknown }>(json) || !json.ok) return [];
		if (!Array.isArray(json.data.lines)) return [];

		return json.data.lines
			.filter(
				(line): line is LineOption =>
					!!line &&
					typeof line === 'object' &&
					typeof (line as LineOption).name === 'string' &&
					typeof (line as LineOption).vehicleType === 'string'
			)
			.map((line) => ({ name: line.name, vehicleType: line.vehicleType }));
	} catch {
		return [];
	}
}

function errorModel(
	stationId: string,
	eventType: 'dep' | 'arr',
	code: string,
	message: string
): UiModel {
	return { stationId, eventType, item: null, error: { code, message } };
}

export async function _fetchDepartures(
	fetchFn: typeof fetch,
	stationId: string,
	eventType: 'dep' | 'arr',
	lines: string[] = [],
	limit: number = DEFAULT_LIMIT
): Promise<UiModel> {
	try {
		let query = `stationId=${encodeURIComponent(stationId)}&eventType=${eventType}`;

		// The server resolves the selection to TRIAS LineRefs; an empty
		// selection omits the parameter so no filter is applied at all.
		if (lines.length > 0) {
			query += `&lines=${encodeURIComponent(lines.join(','))}`;
		}

		// `DEFAULT_LIMIT` is the API's default too, so the default stays out
		// of the request. The clamp is the last line of defence: every caller
		// hands over a bounded number (URL parsing, sidebar input), and an
		// out-of-range one would only come back as a 400 anyway.
		const boundedLimit = clampLimit(limit);
		if (boundedLimit !== DEFAULT_LIMIT) {
			query += `&limit=${boundedLimit}`;
		}

		const res = await fetchFn(`/api/departures?${query}`);

		const text = await res.text();

		let json: unknown = null;
		try {
			json = text ? JSON.parse(text) : null;
		} catch {
			const strings = get(translations);
			return errorModel(stationId, eventType, 'BAD_RESPONSE', strings.error.invalidServerResponse);
		}

		if (isApiEnvelope<WireStationDepartures>(json)) {
			if (json.ok) {
				return { stationId, eventType, item: wireToStationDepartures(json.data), error: null };
			}
			return { stationId, eventType, item: null, error: json.error };
		}

		return errorModel(
			stationId,
			eventType,
			'BAD_RESPONSE',
			get(translations).error.unexpectedResponseFormat
		);
	} catch {
		return errorModel(stationId, eventType, 'NETWORK', get(translations).error.noConnectionShort);
	}
}

export function _extractPlatformNames(departures: StationDepartures | null): string[] {
	if (!departures) return [];

	return sortPlatforms(departures.platforms)
		.map((p) => p.platform.name)
		.filter((name) => name.trim().length > 0);
}

// Union of two platform-name lists, keeping the order of the first one.
// The sidebar options are remembered this way because a line-filtered refetch
// only contains the platforms of the selected lines; without the union the
// dropdown would shrink to those and the user could not add a conflicting
// platform filter any more.
export function _mergePlatformNames(current: string[], incoming: string[]): string[] {
	return [...new Set([...current, ...incoming])];
}

// Serializes query parameters for the address bar. `:` and `,` are legal
// unencoded in a query string, so they are un-escaped again to keep URLs like
// `stationId=de:08212:89&lines=S1,S4` readable and bookmarkable.
export function _serializeQuery(params: string[][]): string {
	return new URLSearchParams(params).toString().replaceAll('%2C', ',').replaceAll('%3A', ':');
}

// Comparison for line names: a leading digit run is the line number and
// compares numerically (1 < 2 < 11 < 12); a digit run after a letter is a
// prefix extension and compares lexicographically, so a line sorts next to
// its family (S5 < S51 < S7, S1 < S11 < S12 < S2). All other characters
// compare lexicographically.
function compareLineNames(a: string, b: string): number {
	let i = 0;
	let j = 0;

	while (i < a.length && j < b.length) {
		const ca = a[i];
		const cb = b[j];
		const aDigit = ca >= '0' && ca <= '9';
		const bDigit = cb >= '0' && cb <= '9';

		if (aDigit && bDigit) {
			let ia = i;
			let ib = j;
			while (ia < a.length && a[ia] >= '0' && a[ia] <= '9') ia++;
			while (ib < b.length && b[ib] >= '0' && b[ib] <= '9') ib++;

			const ra = a.slice(i, ia);
			const rb = b.slice(j, ib);

			if (i === 0) {
				const diff = Number(ra) - Number(rb);
				if (diff !== 0) return diff;
			} else if (ra !== rb) {
				return ra < rb ? -1 : 1;
			}
			i = ia;
			j = ib;
		} else if (ca !== cb) {
			return ca < cb ? -1 : 1;
		} else {
			i++;
			j++;
		}
	}

	return a.length - b.length;
}

// Sort order for the line filter: non-bus lines (trams, S-Bahn, regional)
// first, buses at the end — a rail replacement with them, because it runs as a
// bus even though the feed reports the replaced line's mode. Within a group,
// natural name comparison (1 < 2 < 17 < S1 < S11 < S2).
function compareLineOptions(a: LineOption, b: LineOption): number {
	const typeCmp =
		Number(isBusLike(a.name, a.vehicleType)) - Number(isBusLike(b.name, b.vehicleType));
	if (typeCmp !== 0) return typeCmp;

	return compareLineNames(a.name, b.name);
}

export function _extractLineOptions(departures: StationDepartures | null): LineOption[] {
	if (!departures) return [];

	// One entry per unique line name. The same name can serve as tram and bus
	// (e.g. "1"), so keep a non-bus representative when possible: rail colors
	// are the distinguishing ones on this site.
	const representatives = new Map<string, LineOption>();

	for (const platform of departures.platforms) {
		for (const departure of platform.departures) {
			const name = departure.lineName.trim();
			if (!name) continue;

			const current = representatives.get(name);
			if (
				!current ||
				(isBusLike(name, current.vehicleType) && !isBusLike(name, departure.vehicleType))
			) {
				representatives.set(name, { name, vehicleType: departure.vehicleType });
			}
		}
	}

	return [...representatives.values()].sort(compareLineOptions);
}

// Union of the static per-stop line list (GET /api/stop-lines, backed by
// src/lib/server/stop-lines.ts) and the lines visible in the live departures.
// The live data can add lines the static map does not know (new services,
// detours), and the static data adds lines that are not in the upcoming
// window (rare services) — that is the point of the static list. When both
// know a line, the non-bus representative wins, same rule as
// _extractLineOptions.
export function _mergeLineOptions(
	staticOptions: LineOption[],
	liveOptions: LineOption[]
): LineOption[] {
	const merged = new Map<string, LineOption>();

	for (const option of staticOptions) {
		merged.set(option.name, option);
	}

	for (const option of liveOptions) {
		const existing = merged.get(option.name);
		if (
			!existing ||
			(isBusLike(option.name, existing.vehicleType) && !isBusLike(option.name, option.vehicleType))
		) {
			merged.set(option.name, option);
		}
	}

	return [...merged.values()].sort(compareLineOptions);
}

// The filter keeps a badge for every selected line, even when that line has
// no departures right now (e.g. a once-a-day service the user bookmarked). Such
// a line has no known vehicle type, so its badge uses the default style unless
// the name identifies it (a replacement bus sorts and colours with the buses).
// It can still be toggled off or cleared from the URL.
export function _lineFilterOptions(options: LineOption[], selectedLines: string[]): LineOption[] {
	const known = new Set(options.map((option) => option.name));

	const missing = normalizeLines(selectedLines)
		.filter((name) => !known.has(name))
		.map((name) => ({ name, vehicleType: '' }));

	return [...options, ...missing].sort(compareLineOptions);
}

export function _filterByLineName(
	departures: StationDepartures | null,
	selectedLines: string[]
): PlatformDepartures[] {
	if (!departures) return [];

	const selected = normalizeLines(selectedLines);

	if (selected.length === 0) {
		return departures.platforms;
	}

	// No "nothing matched, show all" fallback: a selected line without current
	// departures (rare service) keeps the filter active and yields an empty
	// list, which the page renders as "no departures match this filter".
	const wanted = new Set(selected);

	return departures.platforms
		.map((platform) => ({
			...platform,
			departures: platform.departures.filter((departure) => wanted.has(departure.lineName.trim()))
		}))
		.filter((platform) => platform.departures.length > 0);
}

// Applies both sidebar filters to the station data.
export function _filterDepartures(
	departures: StationDepartures | null,
	selectedLines: string[],
	selectedPlatforms: string[]
): PlatformDepartures[] {
	if (!departures) return [];

	const hasLineFilter = normalizeLines(selectedLines).length > 0;
	const lineFiltered = _filterByLineName(departures, selectedLines);
	const sorted = sortPlatforms(lineFiltered);

	const selected = selectedPlatforms.map((s) => s.trim()).filter(Boolean);

	if (selected.length === 0) {
		return sorted;
	}

	// `departures` may already be the line-filtered server response, so a
	// selected platform that serves only other lines is simply absent from it.
	// When none of the selected platforms is served, the result is the empty
	// intersection — except without a line filter, where an unserved platform
	// means the live data changed and the stale selection is ignored so the
	// user is never stranded on a blank page.
	const served = new Set(departures.platforms.map((p) => p.platform.name));
	const selectedValid = selected.filter((p) => served.has(p));

	if (selectedValid.length === 0) {
		return hasLineFilter ? [] : sorted;
	}

	return sorted.filter((p) => selectedValid.includes(p.platform.name));
}

// What the board area shows. The chain's order is the whole logic of that
// region, so it lives here instead of in the template: an empty list caused by
// a filter change whose response is still on its way must not be announced as
// "no departures match this filter". The display filter runs against the data
// of the *previous* selection the moment the selection changes (switching from
// tram 6 to tram 1 empties the intersection of "1" with a tram-6 response), so
// without this the board flashed that sentence at every quick line switch —
// telling the user their filter matched nothing, right before the matches
// arrived. Only a settled response may produce an empty state.
export type BoardView =
	| 'error'
	| 'loading'
	| 'loadingSelection'
	| 'unknownStation'
	| 'emptyFiltered'
	| 'emptyStop'
	// A machine message says the stop itself answers nothing (code -4030 without
	// any line filter behind it). The banner above the board carries that copy, so
	// the board area adds no empty-state line on top of it — with a line filter
	// active, "no departures match this filter" would contradict "not being
	// served" while both are about the same empty list.
	| 'stopUnserviced'
	| 'board';

export function _boardView(state: {
	error: UiModel['error'];
	departures: StationDepartures | null;
	shownCount: number;
	// True while the displayed departures were fetched for a different line
	// selection than the one the sidebar currently holds.
	awaitingSelection: boolean;
	hasFilter: boolean;
	// True when the response carries a machine message about the stop as a whole.
	hasStopWideMessage: boolean;
}): BoardView {
	if (state.error) return 'error';
	if (!state.departures) return 'loading';
	if (state.departures.stationName === '') return 'unknownStation';
	if (state.shownCount > 0) return 'board';

	if (state.awaitingSelection) return 'loadingSelection';
	if (state.hasStopWideMessage) return 'stopUnserviced';
	return state.hasFilter ? 'emptyFiltered' : 'emptyStop';
}

function sortPlatforms(platforms: PlatformDepartures[]): PlatformDepartures[] {
	const order = {
		[PlatformType.Rail]: 0,
		[PlatformType.Bus]: 1,
		[PlatformType.Unknown]: 2
	};

	return [...platforms].sort((a, b) => {
		const typeCmp = order[a.platform.type] - order[b.platform.type];
		if (typeCmp !== 0) return typeCmp;

		return a.platform.name.localeCompare(b.platform.name, undefined, {
			numeric: true,
			sensitivity: 'base'
		});
	});
}

// region Keyed-each keys
//
// A key has to be unique inside its list *and* stable from one poll to the next:
// Svelte keeps a component — and whatever it holds open, like a departure's warning
// dialog — for exactly as long as its key survives. Position must therefore not be
// part of a row's identity. The departure window slides: the moment the earliest
// ride leaves it, every row behind it shifts by one, so a key carrying the index
// remounts the whole column on every such poll and closes what the passenger is
// reading.
//
// Upstream does repeat one ride in a response (same line, time and destination), so
// an occurrence counter breaks the tie instead. That costs stability only in the
// rare case where a duplicate in front of another is the one that drops out.

function occurrenceKeys(bases: string[]): string[] {
	const seen = new Map<string, number>();

	return bases.map((base) => {
		const occurrence = (seen.get(base) ?? 0) + 1;
		seen.set(base, occurrence);
		return occurrence === 1 ? base : `${base}#${occurrence}`;
	});
}

export type DepartureRow = { key: string; departure: Departure };

export type BoardColumn = {
	key: string;
	platformDep: PlatformDepartures;
	rows: DepartureRow[];
};

/**
 * The board's two list levels with their keys assigned, so a column and its rows
 * keep their components across a refresh.
 */
export function _boardColumns(platforms: PlatformDepartures[]): BoardColumn[] {
	const keys = occurrenceKeys(platforms.map((p) => `${p.platform.type}-${p.platform.name}`));

	return platforms.map((platformDep, index) => ({
		key: keys[index],
		platformDep,
		rows: _departureRows(platformDep)
	}));
}

export function _departureRows(platformDep: PlatformDepartures): DepartureRow[] {
	const base = `${platformDep.platform.type}-${platformDep.platform.name}`;

	// Platform is part of every row key because the same vehicle can appear on more
	// than one platform; a row's identity is its line, its planned time (real-time
	// shifts must not look like a new ride) and its destination.
	const keys = occurrenceKeys(
		platformDep.departures.map(
			(departure) =>
				`${base}-${departure.lineName}-${departure.plannedTime.getTime()}-${departure.direction.join('-')}`
		)
	);

	return platformDep.departures.map((departure, index) => ({ key: keys[index], departure }));
}
