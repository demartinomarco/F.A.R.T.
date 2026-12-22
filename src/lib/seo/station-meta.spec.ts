import { describe, expect, it } from 'vitest';
import deutsch from '$lib/i18n/deutsch.json';
import english from '$lib/i18n/english.json';
import {
	formatLineSummary,
	stationDescription,
	stationH1,
	stationTitle,
	type StationMetaInput
} from './station-meta';

const kronenplatz: StationMetaInput = {
	known: true,
	isRoot: false,
	stopName: 'Kronenplatz',
	placeName: 'Karlsruhe',
	displayName: 'Kronenplatz (Karlsruhe)',
	lines: ['3', 'E', 'S2', 'S4', 'S5', 'S8'],
	eventType: 'dep',
	translations: deutsch.page
};

describe('station title', () => {
	it('names the stop and the live departure view', () => {
		expect(stationTitle(kronenplatz)).toBe('Kronenplatz (Karlsruhe) – Abfahrten live | F.A.R.T.');
	});

	it('has a dedicated home title', () => {
		expect(stationTitle({ ...kronenplatz, isRoot: true })).toBe(
			'Karlsruhe Hauptbahnhof (Vorplatz) – Abfahrten live | F.A.R.T.'
		);
	});

	it('labels the arrival view', () => {
		expect(stationTitle({ ...kronenplatz, eventType: 'arr' })).toBe(
			'Kronenplatz (Karlsruhe) – Ankünfte live | F.A.R.T.'
		);
	});

	it('falls back without a known stop', () => {
		expect(stationTitle({ ...kronenplatz, known: false })).toBe('Abfahrten live | F.A.R.T.');
	});
});

describe('station H1', () => {
	it('uses the stop name, not the full display name', () => {
		expect(stationH1(kronenplatz)).toBe('Abfahrten am Kronenplatz');
	});

	it('has a dedicated home heading', () => {
		expect(stationH1({ ...kronenplatz, isRoot: true })).toBe(
			'Abfahrten am Karlsruher Hauptbahnhof (Vorplatz)'
		);
	});

	it('labels arrivals', () => {
		expect(stationH1({ ...kronenplatz, eventType: 'arr' })).toBe('Ankünfte am Kronenplatz');
	});
});

describe('line summary', () => {
	it('caps the list and marks the remainder', () => {
		expect(formatLineSummary(['3', 'E', 'S2', 'S4'], 2, deutsch.page.lineListMore)).toBe(
			'3, E u. a.'
		);
	});

	it('deduplicates names and handles an empty list', () => {
		expect(formatLineSummary(['S2', 'S2', ' '], 6, deutsch.page.lineListMore)).toBe('S2');
		expect(formatLineSummary([], 6, deutsch.page.lineListMore)).toBe('');
	});
});

describe('station description', () => {
	it('is unique, mentions the stop, place and lines, and stays short', () => {
		const description = stationDescription(kronenplatz);

		expect(description).toContain('Live-Abfahrten am Kronenplatz in Karlsruhe');
		expect(description).toContain('KVV-Linien');
		expect(description).toContain('F.A.R.T.');
		expect(description.length).toBeLessThanOrEqual(165);
	});

	it('uses the arrival wording for arrivals', () => {
		const description = stationDescription({ ...kronenplatz, eventType: 'arr' });

		expect(description).toContain('Live-Ankünfte am Kronenplatz in Karlsruhe');
		expect(description.length).toBeLessThanOrEqual(165);
	});

	it('still produces a complete sentence without static lines', () => {
		const description = stationDescription({ ...kronenplatz, lines: [] });

		expect(description).toContain('Live-Abfahrten am Kronenplatz in Karlsruhe');
		expect(description).not.toContain('KVV-Linien');
	});

	it('uses the English copy when English is selected', () => {
		const description = stationDescription({
			...kronenplatz,
			translations: english.page
		});

		expect(description).toContain('Live departures at Kronenplatz in Karlsruhe');
		expect(description).toContain('F.A.R.T.');
		expect(description.length).toBeLessThanOrEqual(165);
	});

	it('falls back without a known stop', () => {
		expect(stationDescription({ ...kronenplatz, known: false })).toBe(
			deutsch.page.metaDescriptionWithoutStation
		);
	});
});
