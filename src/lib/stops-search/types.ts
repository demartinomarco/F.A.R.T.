import type { StopMode } from '@/stops/metadata';

export type StopRow = {
	gid: string;
	place_name: string;
	stop_name: string;
	lon: number;
	lat: number;
	slug: string;
	displayName: string;
	shortName: string;
	modes: StopMode[];
	aliases: string[];
	group?: string;
	groupOrder?: number;
	importance: number;
};

export type IndexedStop = StopRow & {
	normalizedNames: string[];
	normalizedPlace: string;
};

export type SearchStopResult = {
	type: 'stop';
	value: string;
	label: string;
	shortLabel: string;
	placeName: string;
	stopName: string;
	slug: string;
	path: string;
	modes: StopMode[];
	distanceKm?: number;
};

export type SearchGroupResult = {
	type: 'group';
	value: string;
	label: string;
	primary: string;
	children: SearchStopResult[];
	distanceKm?: number;
};

export type SearchResult = SearchStopResult | SearchGroupResult;

export type GeoPoint = {
	lat: number;
	lon: number;
};

export type ScoredCandidate = {
	item: IndexedStop;
	textScore: number;
	distanceKm?: number;
};

export function isStopResult(result: SearchResult): result is SearchStopResult {
	return result.type === 'stop';
}

export function isGroupResult(result: SearchResult): result is SearchGroupResult {
	return result.type === 'group';
}
