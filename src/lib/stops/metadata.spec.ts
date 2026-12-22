import { describe, expect, it } from 'vitest';
import { GET } from '../../routes/sitemap.xml/+server';
import {
	getStopByAlias,
	getStopByGid,
	getStopBySlug,
	slugForStop,
	stops,
	stopSlugAliases
} from '../server/stops';
import {
	STOP_MODES,
	groupForGid,
	groupIdForGid,
	slugOverrides,
	stationGroups,
	stopMetadata
} from './metadata';

describe('curated stop metadata', () => {
	it('only references stops that exist in the CSV', () => {
		for (const gid of Object.keys(stopMetadata)) {
			expect(getStopByGid(gid), gid).toBeDefined();
		}
	});

	it('uses known modes and non-empty display names', () => {
		for (const [gid, entry] of Object.entries(stopMetadata)) {
			if (entry.displayName !== undefined) {
				expect(entry.displayName.trim(), gid).not.toBe('');
			}
			for (const mode of entry.modes ?? []) {
				expect(STOP_MODES, gid).toContain(mode);
			}
		}
	});

	it('defines valid groups with at least two existing members and a primary member', () => {
		for (const [groupId, group] of Object.entries(stationGroups)) {
			const members = [...Object.keys(stopMetadata)].filter(
				(gid) => groupIdForGid(gid) === groupId
			);
			expect(members.length, groupId).toBeGreaterThanOrEqual(2);
			expect(members, groupId).toContain(group.primary);
			expect(getStopByGid(group.primary), groupId).toBeDefined();
			expect(group.name.trim(), groupId).not.toBe('');
			expect(group.aliases.length, groupId).toBeGreaterThan(0);
		}
	});

	it('keeps every group member reachable through its curated group', () => {
		for (const gid of Object.keys(stopMetadata)) {
			const groupId = groupIdForGid(gid);
			if (!groupId) continue;
			expect(groupForGid(gid)?.members.length).toBeGreaterThanOrEqual(2);
		}
	});

	it('curates unique slug overrides that do not collide with generated slugs', () => {
		const overrides = slugOverrides();
		const slugs = stops.map((stop) => slugForStop(stop));
		expect(new Set(slugs).size).toBe(stops.length);

		for (const [gid, slug] of Object.entries(overrides)) {
			expect(getStopByGid(gid), gid).toBeDefined();
			expect(slugs.filter((value) => value === slug)).toHaveLength(1);
		}
	});

	it('keeps slug aliases pointing at existing stops and never shadowing a canonical slug', () => {
		for (const [slug, gid] of Object.entries(stopSlugAliases)) {
			expect(getStopByGid(gid), slug).toBeDefined();
			const canonical = getStopBySlug(slug);
			// The home stop's generated slug is intentionally both an alias and
			// its own canonical-map entry; the route still redirects it to `/`.
			expect(canonical?.gid, `alias ${slug} shadows another stop`).toBe(
				canonical ? gid : undefined
			);
		}
	});

	it('keeps curated display names on the server and aliases resolvable', () => {
		expect(getStopByGid('de:08212:89') && slugForStop(getStopByGid('de:08212:89')!)).toBe(
			'karlsruhe-hauptbahnhof-vorplatz'
		);
		expect(getStopByAlias('durlach-karlsruhe-durlach')?.gid).toBe('de:08212:801');
		expect(getStopByAlias('karlsruhe-westbahnhof')?.gid).toBe('de:08212:6005');
		expect(getStopByAlias('karlsruhe-hbf')?.gid).toBe('de:08212:90');
	});

	it('lists only canonical URLs in the sitemap', async () => {
		const response = await GET({} as Parameters<typeof GET>[0]);
		const body = await response.text();

		expect(body).toContain('/karlsruhe-durlach<');
		expect(body).toContain('/karlsruhe-west-bus<');
		expect(body).not.toContain('/durlach-karlsruhe-durlach<');
		expect(body).not.toContain('/karlsruhe-westbahnhof<');
		expect(body).not.toContain('/karlsruhe-hbf<');
	});
});
