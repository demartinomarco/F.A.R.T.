import type {
	Disruption,
	EventType,
	PlatformDepartures,
	StationDepartures,
	StationMessage
} from './types';

import { getKvvTriasConfig } from './env';
import { nowBerlinIso } from './time';
import { buildStopEventRequestXml } from './xml';
import { postXml } from './http';
import {
	parseTriasXml,
	extractStopEventResults,
	extractSituationNodes,
	extractErrorMessages
} from './parse';
import {
	mapStopEventResultToDeparture,
	consolidateWagons,
	mapSituationNode,
	mapErrorMessageNode,
	type MappedDeparture
} from './map';
import { KvvTriasError } from './errors';
import { stopsIdNameMap } from '@/server/stops';
import { formatStopDisplayName } from '@/stops/slug';
import { resolveLineRefs } from '@/server/stop-lines';
import { DEFAULT_LIMIT, LIMIT_ERROR_MESSAGE, MAX_LIMIT, MIN_LIMIT } from '@/limit-param';
import { getUpstreamDepartureResultCount } from '@/departure-limit';

function isValidStationId(id: string): boolean {
	// Keep it permissive; TRIAS IDs look like "de:08212:89"
	return typeof id === 'string' && id.length >= 4 && id.length <= 64;
}

export async function getDepartures(
	stationId: string,
	eventType: EventType,
	limit = DEFAULT_LIMIT,
	// Published line names to restrict the response to. TRIAS can only filter
	// by internal LineRefs, so the names are resolved against the static
	// line-ref dataset; unknown names disable the filter (fail-open) instead
	// of erroring, so a renamed line never breaks the page.
	lineNames: string[] = []
): Promise<StationDepartures> {
	if (!isValidStationId(stationId)) {
		throw new KvvTriasError({
			code: 'BAD_PARAMS',
			status: 400,
			message: 'Invalid stationId'
		});
	}
	if (eventType !== 'dep' && eventType !== 'arr') {
		throw new KvvTriasError({
			code: 'BAD_PARAMS',
			status: 400,
			message: 'Invalid eventType (must be dep|arr)'
		});
	}
	if (!Number.isInteger(limit) || limit < MIN_LIMIT || limit > MAX_LIMIT) {
		throw new KvvTriasError({
			code: 'BAD_PARAMS',
			status: 400,
			message: LIMIT_ERROR_MESSAGE
		});
	}

	const station = stopsIdNameMap.get(stationId) ?? { place_name: '', stop_name: '' };
	const stationName = formatStopDisplayName(station.place_name, station.stop_name);

	const { apiUrl, requestorRef } = getKvvTriasConfig();

	// Resolve the requested published names to internal LineRefs. null means
	// "no filter": nothing was selected, or at least one name is unknown to
	// the static dataset (fail-open — the client-side line filter still keeps
	// the display in sync).
	const lineFilter = lineNames.length > 0 ? resolveLineRefs(lineNames) : null;

	const xmlRequest = buildStopEventRequestXml({
		requestorRef,
		stopPlaceRef: stationId,
		depArrTime: nowBerlinIso(),
		stopEventType: eventType === 'dep' ? 'departure' : 'arrival',
		// Over-fetch because merging below can drop entries. The final response
		// is sliced back to the requested limit.
		numberOfResults: getUpstreamDepartureResultCount(limit),
		lineRefs: lineFilter ?? undefined
	});

	const xmlResponse = await postXml(apiUrl, xmlRequest);
	const parsed = parseTriasXml(xmlResponse);
	const results = extractStopEventResults(parsed);

	// Warnings & info messages — parsing must never break the board.
	const disruptions = mapDisruptions(parsed);
	const situationsByNumber = new Map(disruptions.map((s) => [s.situationNumber, s]));
	let errorMessages = mapErrorMessages(parsed);

	const mappedDepartures = results
		.map((r) => mapStopEventResultToDeparture(r, situationsByNumber))
		.filter((x): x is NonNullable<typeof x> => x != null);

	// Merge duplicate wagon entries, then sort by effective departure time and
	// only keep the requested number of departures. Slicing happens before the
	// platform grouping so that the total (not just each platform) respects the
	// limit.
	const deduplicatedDepartures = consolidateWagons(mappedDepartures)
		.sort((a, b) => {
			const at = (a.departure.realTime ?? a.departure.plannedTime).getTime();
			const bt = (b.departure.realTime ?? b.departure.plannedTime).getTime();
			return at - bt;
		})
		.slice(0, limit);

	// A `-4030` that answers a LineFilter does not say the stop is closed; it says
	// this stop serves none of the requested lines. Waldstadt Zentrum answers it
	// for bus 31 while tram 4 runs there every few minutes, and Kaiserplatz —
	// served by nothing at all — answers it identically, byte for byte. The two
	// are indistinguishable in the response, so drop the filter to find out which
	// one it is: the passenger-facing copy differs completely ("no departures match
	// this filter" versus "this stop is not being served"), and showing the
	// closure notice over a filter that merely excludes a line is both wrong and,
	// next to the filter's own empty state, noise.
	//
	// `resolveLineRefs` answers null or a non-empty list, so `!== null` already
	// means a LineFilter went upstream. If that ever changes, skipping the probe
	// keeps the message — the safe direction.
	if (lineFilter !== null && deduplicatedDepartures.length === 0 && errorMessages.length > 0) {
		if (!(await stopAnswersNothingAtAll(stationId, eventType, apiUrl))) {
			errorMessages = [];
		}
	}

	// Situations whose affected-stop list mentions this station are station-level
	// disruptions: they belong into the banner, not into single departure rows.
	const stationSituations = disruptions.filter((s) => isStationSituation(s, stationId));
	const stationSituationsByNumber = new Set(stationSituations.map((s) => s.situationNumber));

	// Everything the station banner already shows is not repeated per departure.
	for (const { departure } of deduplicatedDepartures) {
		departure.situations = departure.situations.filter(
			(s) => !stationSituationsByNumber.has(s.situationNumber)
		);
	}

	return {
		stationName,
		cityName: station.place_name,
		platforms: groupByPlatform(deduplicatedDepartures),
		errorMessages,
		stationSituations
	};
}

/**
 * Normalizes all PtSituation nodes, silently dropping malformed entries.
 * Deliberately keeps situations even without a validity period.
 */
function mapDisruptions(doc: unknown): Disruption[] {
	const disruptions: Disruption[] = [];
	const seen = new Set<string>();

	for (const node of extractSituationNodes(doc)) {
		try {
			const situation = mapSituationNode(node);
			if (!situation) continue;
			if (seen.has(situation.situationNumber)) continue;
			seen.add(situation.situationNumber);
			// Drop only when definitively expired (provider may keep them cached).
			if (situation.validUntil && situation.validUntil.getTime() < Date.now()) continue;

			disruptions.push(situation);
		} catch {
			// Never let one broken situation take down the departure board.
		}
	}

	return disruptions;
}

function mapErrorMessages(doc: unknown): StationMessage[] {
	const messages: StationMessage[] = [];
	const seen = new Set<string>();

	for (const node of extractErrorMessages(doc)) {
		try {
			const message = mapErrorMessageNode(node);
			if (!message) continue;
			const key = `${message.code}:${message.text}`;
			if (seen.has(key)) continue;
			seen.add(key);
			messages.push(message);
		} catch {
			// Same policy as mapDisruptions.
		}
	}

	return messages;
}

/**
 * A situation is station-level when its affected-stop list contains this stop
 * (exact match, or the ref with additional segments after the stop id).
 */
function isStationSituation(s: Disruption, stationId: string): boolean {
	return s.affectedStopIds.some((ref) => ref === stationId || ref.startsWith(`${stationId}:`));
}

function groupByPlatform(mapped: MappedDeparture[]): PlatformDepartures[] {
	const platforms = new Map<string, PlatformDepartures>();

	for (const { platform, departure } of mapped) {
		const key = `${platform.type}:${platform.name}`;
		let group = platforms.get(key);

		if (!group) {
			group = {
				platform,
				departures: []
			};
			platforms.set(key, group);
		}

		group.departures.push(departure);
	}

	return [...platforms.values()];
}

const STOP_PROBE_TTL_MS = 60_000;
const STOP_PROBE_CACHE_MAX = 500;

/** The probe's answer plus the moment it stops being trustworthy. */
const stopProbeCache = new Map<string, { answers: boolean; until: number }>();

/** Test seam: the cache outlives a single getDepartures() call by design. */
export function _resetStopProbeCache(): void {
	stopProbeCache.clear();
}

/**
 * Asks the same stop for departures without any line filter and answers whether
 * there is nothing to show at all.
 *
 * Only the fact that something came back matters, so the probe asks for a single
 * result. A request that fails or cannot be parsed counts as "nothing at all":
 * silencing a possibly real closure on the strength of a network hiccup would be
 * the worse mistake.
 *
 * The answer is cached briefly. The state that triggers the probe — a line filter
 * that empties the board while the stop itself answers — is one a rider can leave
 * open, and the board polls every 15 s, so without a cache that state doubles the
 * upstream request rate indefinitely. The TTL is the stalemate between that cost
 * and freshness: at worst a stop that closes (or reopens) behind a filter is
 * described by yesterday's answer for a minute.
 */
async function stopAnswersNothingAtAll(
	stationId: string,
	eventType: EventType,
	apiUrl: string
): Promise<boolean> {
	const key = `${stationId}|${eventType}`;
	const cached = stopProbeCache.get(key);
	if (cached && cached.until > Date.now()) {
		return cached.answers;
	}

	const answersNothing = await probeUnfiltered(stationId, eventType, apiUrl);

	stopProbeCache.set(key, { answers: answersNothing, until: Date.now() + STOP_PROBE_TTL_MS });
	// Station ids come from the URL, so the cache must not grow with the id space
	// (same reasoning as the cache in src/lib/server/stop-lines.ts). Map keeps the
	// insertion position of an updated key, so this bounds the size rather than
	// acting as an LRU.
	if (stopProbeCache.size > STOP_PROBE_CACHE_MAX) {
		const oldest = stopProbeCache.keys().next();
		if (!oldest.done) stopProbeCache.delete(oldest.value);
	}

	return answersNothing;
}

async function probeUnfiltered(
	stationId: string,
	eventType: EventType,
	apiUrl: string
): Promise<boolean> {
	const { requestorRef } = getKvvTriasConfig();

	try {
		const xml = await postXml(
			apiUrl,
			buildStopEventRequestXml({
				requestorRef,
				stopPlaceRef: stationId,
				depArrTime: nowBerlinIso(),
				stopEventType: eventType === 'dep' ? 'departure' : 'arrival',
				numberOfResults: 1
			})
		);
		return extractStopEventResults(parseTriasXml(xml)).length === 0;
	} catch {
		return true;
	}
}
