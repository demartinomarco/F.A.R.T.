import rawMetadata from '$lib/assets/stop-metadata.json';

export const STOP_MODES = ['train', 'sbahn', 'tram', 'bus', 'coach', 'seval'] as const;

export type StopMode = (typeof STOP_MODES)[number];

export type StopMetadata = {
	displayName?: string;
	shortName?: string;
	modes?: StopMode[];
	aliases?: string[];
	group?: string;
	groupOrder?: number;
	importance?: number;
	slug?: string;
};

export type StationGroupMetadata = {
	name: string;
	aliases: string[];
	primary: string;
};

type MetadataFile = {
	groups: Record<string, StationGroupMetadata>;
	stops: Record<string, StopMetadata>;
};

const metadata = rawMetadata as MetadataFile;

export const stopMetadata: Readonly<Record<string, StopMetadata>> = metadata.stops;
export const stationGroups: Readonly<Record<string, StationGroupMetadata>> = metadata.groups;

const metadataByGid = new Map<string, StopMetadata>(Object.entries(stopMetadata));

/** Members of each group in the curated order. */
const groupMembers = new Map<string, string[]>();

for (const [gid, entry] of metadataByGid) {
	if (!entry.group) continue;
	const members = groupMembers.get(entry.group) ?? [];
	members.push(gid);
	groupMembers.set(entry.group, members);
}

for (const members of groupMembers.values()) {
	members.sort((a, b) => {
		const orderDiff =
			(metadataByGid.get(a)?.groupOrder ?? 999) - (metadataByGid.get(b)?.groupOrder ?? 999);
		return orderDiff !== 0 ? orderDiff : a.localeCompare(b);
	});
}

export function metadataForGid(gid: string): StopMetadata | undefined {
	return metadataByGid.get(gid);
}

export function displayNameOverrideForGid(gid: string): string | undefined {
	return metadataByGid.get(gid)?.displayName;
}

export function shortNameForGid(gid: string, fallback: string): string {
	return metadataByGid.get(gid)?.shortName ?? fallback;
}

export function modesForGid(gid: string): StopMode[] {
	return metadataByGid.get(gid)?.modes ?? [];
}

export function aliasesForGid(gid: string): string[] {
	return metadataByGid.get(gid)?.aliases ?? [];
}

export function importanceForGid(gid: string): number {
	return metadataByGid.get(gid)?.importance ?? 0;
}

export function groupIdForGid(gid: string): string | undefined {
	return metadataByGid.get(gid)?.group;
}

export function slugOverrides(): Record<string, string> {
	const overrides: Record<string, string> = {};
	for (const [gid, entry] of metadataByGid) {
		if (entry.slug) overrides[gid] = entry.slug;
	}
	return overrides;
}

export type ResolvedStationGroup = StationGroupMetadata & {
	id: string;
	members: string[];
};

export function groupForGid(gid: string): ResolvedStationGroup | undefined {
	const groupId = groupIdForGid(gid);
	if (!groupId) return undefined;
	const group = Object.hasOwn(stationGroups, groupId) ? stationGroups[groupId] : undefined;
	if (!group) return undefined;

	return {
		id: groupId,
		...group,
		members: groupMembers.get(groupId) ?? [gid]
	};
}

export function groupAliasesForGid(gid: string): string[] {
	const group = groupForGid(gid);
	if (!group) return [];
	return [group.name, ...group.aliases];
}
