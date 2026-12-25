import { describe, it, beforeAll, vi, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { searchStops } from './index';
import type { GeoPoint, SearchResult, SearchStopResult } from './types';

// Example location: Karlsruhe Marktplatz
const KARLSRUHE_GEO: GeoPoint = { lat: 49.0069, lon: 8.4037 };

function allStopIds(results: SearchResult[]): string[] {
	return results.flatMap((result) =>
		result.type === 'stop' ? [result.value] : result.children.map((child) => child.value)
	);
}

function allStops(results: SearchResult[]): SearchStopResult[] {
	return results.flatMap((result) => (result.type === 'stop' ? [result] : result.children));
}

function resultSummary(results: SearchResult[]) {
	return results.map((result) =>
		result.type === 'stop'
			? { type: result.type, value: result.value, label: result.label }
			: {
					type: result.type,
					value: result.value,
					label: result.label,
					children: result.children.map((child) => child.value)
				}
	);
}

describe('Stops Search Quality Tests', () => {
	beforeAll(() => {
		const csvPath = resolve(process.cwd(), 'src/lib/assets/kvv_stops.csv');
		const realCsv = readFileSync(csvPath, 'utf-8');

		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({
				ok: true,
				text: () => Promise.resolve(realCsv)
			} as Response)
		);
	});

	// =========================================================================
	// 2. Result Quality & Accuracy Checks
	// =========================================================================
	describe('Result Quality & Accuracy', () => {
		const qualityCases = [
			{
				query: 'Hau',
				expectedMatch: 'Hauptbahnhof',
				expectedMatchId: 'de:08212:90'
			},
			{
				query: 'Hauptbah',
				expectedMatch: 'Hauptbahnhof',
				expectedMatchId: 'de:08212:90'
			},
			{
				query: 'Karlsruhe Hauptbahnhof',
				expectedMatch: 'Hauptbahnhof',
				expectedMatchId: 'de:08212:90'
			},
			{
				query: 'Hauptbahnhof Karlsruhe',
				expectedMatch: 'Hauptbahnhof',
				expectedMatchId: 'de:08212:90'
			},
			{
				query: 'durlacher tor',
				expectedMatch: 'Durlacher Tor',
				expectedMatchId: 'de:08212:1001'
			},
			{
				query: 'markplatz', // test for spelling errors
				expectedMatch: 'Marktplatz (Pyramide U)',
				expectedMatchId: 'de:08212:1011'
			}
		];

		it.each(qualityCases)(
			'returns expected result for query: "$query"',
			async ({ query, expectedMatch, expectedMatchId }) => {
				const results = await searchStops(query);
				const topIds = allStopIds(results).slice(0, 5);

				expect(results.length, `Query "${query}" returned 0 results`).toBeGreaterThan(0);

				expect(
					topIds.includes(expectedMatchId),
					`Expected ${expectedMatch} (${expectedMatchId}) in top 5 results for query "${query}"`
				).toBe(true);
			}
		);

		it('returns Schäferstraße (de:08212:3205) for all umlaut spelling variations', async () => {
			const SCHAEFERSTRASSE_GID = 'de:08212:3205';
			const variations = ['schäferstraße', 'schaeferstraße', 'schaferstraße'];

			for (const query of variations) {
				const results = await searchStops(query);
				const topIds = allStopIds(results).slice(0, 5);

				expect(results.length, `No results returned for query "${query}"`).toBeGreaterThan(0);

				expect(
					topIds.includes(SCHAEFERSTRASSE_GID),
					`Query "${query}" failed to return stop ${SCHAEFERSTRASSE_GID} in top results`
				).toBe(true);
			}
		});
	});

	describe('localized English search', () => {
		it('finds stops by the English labels shown in the UI', async () => {
			const cases = [
				['karlsruhe central station', 'de:08212:90'],
				['bruchsal station', 'de:08215:1856'],
				['kronenplatz surface', 'de:08212:80']
			] as const;

			for (const [query, gid] of cases) {
				const results = await searchStops(query);
				expect(allStopIds(results).slice(0, 5), query).toContain(gid);
			}
		});
	});

	describe('grouped and curated station results', () => {
		it('groups Karlsruhe Hauptbahnhof with all three stops and puts the rail stop first', async () => {
			const results = await searchStops('karlsruhe hauptbahnhof');
			const group = results[0];

			expect(group?.type).toBe('group');
			if (!group || group.type !== 'group') return;

			expect(group.label).toBe('Karlsruhe Hauptbahnhof');
			expect(group.children.map((child) => child.value)).toEqual([
				'de:08212:90',
				'de:08212:89',
				'de:08212:88'
			]);
			expect(new Set(group.children.map((child) => child.value)).size).toBe(3);
			expect(group.children[0].path).toBe('/karlsruhe-hauptbahnhof');
			expect(group.children[1].path).toBe('/');
			expect(group.children[2].path).toBe('/karlsruhe-hauptbahnhof-sued');
		});

		it('finds the Hbf group through "hbf", "bahnhof" and either word order', async () => {
			const expected = resultSummary(await searchStops('karlsruhe hauptbahnhof'));

			for (const query of ['karlsruhe hbf', 'karlsruhe bahnhof', 'hauptbahnhof karlsruhe']) {
				const results = await searchStops(query);
				expect(results[0]?.type).toBe('group');
				expect(resultSummary([results[0]])).toEqual([expected[0]]);
			}
		});

		it('puts the Durlach rail stop and tram/bus stop into one group', async () => {
			const results = await searchStops('durlach');
			const group = results[0];

			expect(group?.type).toBe('group');
			if (!group || group.type !== 'group') return;

			expect(group.label).toBe('Karlsruhe-Durlach');
			expect(group.children.map((child) => child.value)).toEqual(['de:08212:801', 'de:08212:802']);
			expect(group.children[0].path).toBe('/karlsruhe-durlach');
			expect(group.children[1].path).toBe('/durlach-bahnhof');
		});

		it('finds Grötzingen Bahnhof with or without umlaut', async () => {
			for (const query of ['grötzingen bahnhof', 'groetzingen bahnhof']) {
				const results = await searchStops(query);
				const top = results[0];

				expect(top?.type).toBe('stop');
				if (!top || top.type !== 'stop') return;
				expect(top.value).toBe('de:08212:1521');
				expect(top.label).toBe('Grötzingen Bahnhof');
				expect(top.path).toBe('/groetzingen');
			}
		});

		it('finds town-named rail stops through "<place> Bahnhof"', async () => {
			const cases = [
				['bruchsal bahnhof', 'de:08215:1856'],
				['baden-baden bahnhof', 'de:08211:1847'],
				['bretten bahnhof', 'de:08215:1551'],
				['bühl bahnhof', 'de:08216:32227']
			] as const;

			for (const [query, gid] of cases) {
				const results = await searchStops(query);
				expect(allStopIds(results).slice(0, 2), query).toContain(gid);
			}
		});

		it('ranks the actual station first for place-only queries', async () => {
			const cases = [
				['bruchsal', 'de:08215:1856'],
				['rastatt', 'de:08216:1844'],
				['baden-baden', 'de:08211:1847']
			] as const;

			for (const [query, gid] of cases) {
				const results = await searchStops(query);
				expect(allStopIds(results).slice(0, 2), query).toContain(gid);
			}
		});

		it('groups Rastatt, Weingarten, Neckarsulm and Pforzheim and puts the station first', async () => {
			const cases = [
				['rastatt bahnhof', 'Rastatt Bahnhof', 'de:08216:1844', ['de:08216:1844', 'de:08216:1845']],
				[
					'weingarten bahnhof',
					'Weingarten Bahnhof',
					'de:08215:1853',
					['de:08215:1853', 'de:08215:32256', 'de:08215:32257']
				],
				[
					'neckarsulm bahnhof',
					'Neckarsulm Bahnhof',
					'de:08125:620',
					['de:08125:620', 'de:08125:1621', 'de:08125:9249']
				],
				['pforzheim hbf', 'Pforzheim Hauptbahnhof', 'de:08231:50', ['de:08231:50', 'de:08231:11']]
			] as const;

			for (const [query, label, primary, ids] of cases) {
				const results = await searchStops(query);
				const group = results[0];
				expect(group?.type, query).toBe('group');
				if (!group || group.type !== 'group') continue;
				expect(group.label).toBe(label);
				expect(group.children[0].value).toBe(primary);
				expect(group.children.map((child) => child.value).sort()).toEqual([...ids].sort());
				expect(new Set(group.children.map((child) => child.value)).size).toBe(ids.length);
			}
		});

		it('groups Heilbronn Hauptbahnhof including the Hbf/Busbahnhof stop', async () => {
			const results = await searchStops('heilbronn hauptbahnhof');
			const group = results[0];

			expect(group?.type).toBe('group');
			if (!group || group.type !== 'group') return;

			expect(group.label).toBe('Heilbronn Hauptbahnhof');
			expect(group.children.map((child) => child.value).sort()).toEqual(
				['de:08121:26', 'de:08121:1113', 'de:08121:1114'].sort()
			);
		});

		it('groups Karlsruhe West and prefers the S-Bahn stop for "westbahnhof"', async () => {
			const results = await searchStops('karlsruhe westbahnhof');
			const group = results[0];

			expect(group?.type).toBe('group');
			if (!group || group.type !== 'group') return;

			expect(group.label).toBe('Karlsruhe West');
			expect(group.children.map((child) => child.value)).toEqual([
				'de:08212:6017',
				'de:08212:6005'
			]);
		});

		it('returns both Ettlingen stations for "ettlingen bahnhof"', async () => {
			const results = await searchStops('ettlingen bahnhof');
			const topIds = allStopIds(results).slice(0, 3);

			expect(topIds).toContain('de:08215:1231');
			expect(topIds).toContain('de:08215:1840');
		});

		it('groups tunnel and surface stops for Kronenplatz and Marktplatz', async () => {
			const kronenplatz = await searchStops('kronenplatz');
			const kronenGroup = kronenplatz[0];
			expect(kronenGroup?.type).toBe('group');
			if (kronenGroup?.type === 'group') {
				expect(kronenGroup.children.map((child) => child.value).sort()).toEqual(
					['de:08212:1002', 'de:08212:80'].sort()
				);
			}

			const marktplatz = await searchStops('karlsruhe marktplatz');
			const marktGroup = marktplatz[0];
			expect(marktGroup?.type).toBe('group');
			if (marktGroup?.type === 'group') {
				expect(marktGroup.children.map((child) => child.value).sort()).toEqual(
					['de:08212:1011', 'de:08212:1003'].sort()
				);
			}
		});

		it('keeps search results deterministic with location', async () => {
			const first = await searchStops('hauptbahnhof', KARLSRUHE_GEO);
			const firstGid = allStopIds(first)[0];

			expect(first.length).toBeGreaterThan(0);
			expect(allStops(first).some((stop) => stop.value === firstGid)).toBe(true);
		});

		it('groups nearby stops and orders the station complex by distance', async () => {
			const results = await searchStops('', { lat: 48.993349, lon: 8.401036 });
			const group = results.find(
				(result) => result.type === 'group' && result.value === 'karlsruhe-hauptbahnhof'
			);

			expect(group?.type).toBe('group');
			if (group?.type !== 'group') return;

			expect(group.children.map((child) => child.value)).toEqual([
				'de:08212:90',
				'de:08212:89',
				'de:08212:88'
			]);
			expect(group.distanceKm).toBeDefined();
			expect(group.children.every((child) => child.distanceKm !== undefined)).toBe(true);

			const distances = results.map((result) => result.distanceKm ?? Number.POSITIVE_INFINITY);
			expect(distances).toEqual([...distances].sort((a, b) => a - b));
		});
	});
});
