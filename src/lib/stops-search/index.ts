import { pathForStop } from '@/stops/slug';
import { groupForGid } from '@/stops/metadata';
import { getSearchIndex } from './indexer';
import { haversineKm } from './geo';
import { normalizeSearchText, sortedTokenKey } from './text';
import {
	type GeoPoint,
	type IndexedStop,
	type ScoredCandidate,
	type SearchGroupResult,
	type SearchResult,
	type SearchStopResult
} from './types';

const CONFIG = {
	FINAL_LIMIT: 8,
	EMPTY_LIMIT: 9,
	DIST_WEIGHT: 30,
	NORM_DIST_KM: 25,
	GROUP_ALIAS_BONUS: 2
};

const GENERIC_STATION_WORDS = new Set(['bahnhof', 'hauptbahnhof', 'hbf']);

export function normalizeQuery(q: string): string {
	return normalizeSearchText(q);
}

function queryTokens(query: string): string[] {
	return query.split(' ').filter(Boolean);
}

function hasExactOrSortedMatch(name: string, query: string, querySorted: string): boolean {
	return name === query || sortedTokenKey(name) === querySorted;
}

function tokenCoverage(name: string, tokens: string[]): number {
	if (tokens.length === 0) return 0;
	const nameTokens = name.split(' ').filter(Boolean);
	let covered = 0;

	for (const token of tokens) {
		if (
			nameTokens.some(
				(nameToken) =>
					nameToken === token ||
					nameToken.startsWith(token) ||
					(token.length >= 4 && nameToken.includes(token))
			)
		) {
			covered++;
		}
	}

	return covered;
}

function scoreStop(
	item: IndexedStop,
	query: string,
	querySorted: string,
	tokens: string[],
	rank: number,
	location?: GeoPoint
): ScoredCandidate {
	const distanceKm = location ? haversineKm(location, item) : undefined;

	if (!query) {
		return {
			item,
			textScore: distanceKm ?? 0,
			distanceKm
		};
	}

	let score: number;

	if (item.normalizedNames.some((name) => hasExactOrSortedMatch(name, query, querySorted))) {
		score = 120;
	} else if (item.normalizedNames.some((name) => name.startsWith(query))) {
		score = 90;
	} else if (item.normalizedNames.some((name) => name.includes(query))) {
		score = 72;
	} else {
		let bestCoverage = 0;
		for (const name of item.normalizedNames) {
			bestCoverage = Math.max(bestCoverage, tokenCoverage(name, tokens));
		}

		if (tokens.length > 0 && bestCoverage === tokens.length) {
			score = 60;
		} else {
			// Typo-tolerant uFuzzy matches still make it into the list; keep
			// their fuzzy rank meaningful without letting them outrank exact
			// or alias matches.
			score = 26 - Math.min(rank, 14) * 1.2;
		}
	}

	if (item.normalizedPlace && item.normalizedPlace === query) {
		score = Math.max(score, 42);
	}

	// Curated importance separates a place's main station from its many
	// local stops while keeping exact/alias matches above it.
	score += item.importance * 0.25;

	if (distanceKm !== undefined) {
		score -= Math.min(distanceKm / CONFIG.NORM_DIST_KM, 1) * CONFIG.DIST_WEIGHT;
	}

	return { item, textScore: score, distanceKm };
}

function matchCandidates(
	index: Awaited<ReturnType<typeof getSearchIndex>>,
	query: string
): Array<{ idx: number; rank: number }> {
	const [idxs, , order] = index.uf.search(index.haystack, query);
	if (!idxs || idxs.length === 0) return [];

	const matches: Array<{ idx: number; rank: number }> = [];
	const seen = new Set<number>();

	if (order) {
		for (let i = 0; i < order.length; i++) {
			const idx = idxs[order[i]];
			if (idx === undefined || seen.has(idx)) continue;
			seen.add(idx);
			matches.push({ idx, rank: i });
		}
	} else {
		for (let i = 0; i < idxs.length; i++) {
			const idx = idxs[i];
			if (seen.has(idx)) continue;
			seen.add(idx);
			matches.push({ idx, rank: i });
		}
	}

	return matches;
}

function toStopResult(scored: ScoredCandidate): SearchStopResult {
	const { item, distanceKm } = scored;

	return {
		type: 'stop',
		value: item.gid,
		label: item.displayName,
		shortLabel: item.shortName,
		placeName: item.place_name,
		stopName: item.stop_name,
		slug: item.slug,
		path: pathForStop(item.gid, item.slug),
		modes: item.modes,
		distanceKm
	};
}

type GroupEntry = {
	item: IndexedStop;
	group: NonNullable<ReturnType<typeof groupForGid>>;
	members: ScoredCandidate[];
	score: number;
};

function scoreMissingMember(
	item: IndexedStop | undefined,
	query: string,
	querySorted: string,
	tokens: string[],
	location?: GeoPoint
): ScoredCandidate | null {
	if (!item) return null;
	return scoreStop(item, query, querySorted, tokens, 99, location);
}

function buildResults(
	index: Awaited<ReturnType<typeof getSearchIndex>>,
	query: string,
	candidates: ScoredCandidate[],
	location?: GeoPoint
): SearchResult[] {
	const querySorted = sortedTokenKey(query);
	const tokens = queryTokens(query);
	const nearby = query.length === 0;
	const byGid = new Map(candidates.map((candidate) => [candidate.item.gid, candidate]));
	const normal: Array<{ result: SearchResult; score: number; distanceKm?: number }> = [];
	const groups = new Map<string, GroupEntry>();

	for (const candidate of candidates) {
		const group = groupForGid(candidate.item.gid);
		if (!group || group.members.length < 2) {
			normal.push({
				result: toStopResult(candidate),
				score: candidate.textScore,
				distanceKm: candidate.distanceKm
			});
			continue;
		}

		const existing = groups.get(group.id);
		if (existing) {
			// Text scores are ranked highest-first, while nearby scores are
			// distances and therefore ranked lowest-first.
			existing.score = nearby
				? Math.min(existing.score, candidate.textScore)
				: Math.max(existing.score, candidate.textScore);
			continue;
		}

		const members: ScoredCandidate[] = [];
		for (const gid of group.members) {
			const scored =
				byGid.get(gid) ??
				scoreMissingMember(index.byGid.get(gid), query, querySorted, tokens, location);
			if (scored) members.push(scored);
		}

		const score = nearby
			? Math.min(...members.map((member) => member.textScore))
			: Math.max(...members.map((member) => member.textScore));
		groups.set(group.id, {
			item: candidate.item,
			group,
			members,
			// The text alias bonus must not make a farther station group outrank
			// a closer nearby result.
			score: nearby ? score : score + CONFIG.GROUP_ALIAS_BONUS
		});
	}

	const groupResults: Array<{ result: SearchGroupResult; score: number; distanceKm?: number }> = [];

	for (const entry of groups.values()) {
		const memberScore = (member: ScoredCandidate) =>
			member.textScore + (member.item.gid === entry.group.primary ? 2 : 0);
		const members = entry.members.slice().sort((a, b) => {
			if (nearby) {
				const distanceDiff =
					(a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY);
				if (distanceDiff !== 0) return distanceDiff;

				const primaryDiff =
					Number(b.item.gid === entry.group.primary) - Number(a.item.gid === entry.group.primary);
				return primaryDiff || a.item.gid.localeCompare(b.item.gid);
			}

			return memberScore(b) - memberScore(a) || a.item.gid.localeCompare(b.item.gid);
		});

		const children = members.map(toStopResult);
		const distanceKm = members.reduce<number | undefined>((nearest, member) => {
			if (member.distanceKm === undefined) return nearest;
			if (nearest === undefined || member.distanceKm < nearest) return member.distanceKm;
			return nearest;
		}, undefined);

		groupResults.push({
			result: {
				type: 'group',
				value: entry.group.id,
				label: entry.group.name,
				primary: entry.group.primary,
				children,
				distanceKm
			},
			score: entry.score,
			distanceKm
		});
	}

	return [...normal, ...groupResults]
		.sort((a, b) => {
			if (nearby) {
				const distanceDiff =
					(a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY);
				if (distanceDiff !== 0) return distanceDiff;

				const aPrimary = a.result.type === 'group' ? a.result.primary : a.result.value;
				const bPrimary = b.result.type === 'group' ? b.result.primary : b.result.value;
				return aPrimary.localeCompare(bPrimary);
			}

			if (b.score !== a.score) return b.score - a.score;
			if (a.distanceKm !== undefined && b.distanceKm !== undefined) {
				return a.distanceKm - b.distanceKm;
			}
			return 0;
		})
		.slice(0, nearby ? CONFIG.EMPTY_LIMIT : CONFIG.FINAL_LIMIT)
		.map((entry) => entry.result);
}

/** Fallback for queries with an extra generic word, e.g. "Grötzingen Bahnhof". */
function fallbackQueries(query: string): string[] {
	const tokens = queryTokens(query);
	if (tokens.length <= 1) return [];

	const meaningful = tokens.filter((token) => !GENERIC_STATION_WORDS.has(token));
	if (meaningful.length > 0 && meaningful.length < tokens.length) {
		return [meaningful.join(' ')];
	}

	if (tokens.length > 1) return [tokens.slice(0, -1).join(' ')];

	return [];
}

export async function searchStops(q: string, location?: GeoPoint): Promise<SearchResult[]> {
	const query = normalizeQuery(q);
	const index = await getSearchIndex();

	if (!query && !location) return [];

	if (!query) {
		const candidates = index.stops
			.map((item) => scoreStop(item, '', '', [], 0, location))
			.sort(
				(a, b) =>
					(a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY) ||
					a.item.gid.localeCompare(b.item.gid)
			);

		return buildResults(index, '', candidates, location);
	}

	let activeQuery = query;
	let matches = matchCandidates(index, activeQuery);

	if (matches.length === 0) {
		for (const fallback of fallbackQueries(query)) {
			matches = matchCandidates(index, fallback);
			if (matches.length > 0) {
				activeQuery = fallback;
				break;
			}
		}
	}

	if (matches.length === 0) return [];

	const candidates = matches.map(({ idx, rank }) =>
		scoreStop(
			index.stops[idx],
			activeQuery,
			sortedTokenKey(activeQuery),
			queryTokens(activeQuery),
			rank,
			location
		)
	);

	return buildResults(index, activeQuery, candidates, location);
}
