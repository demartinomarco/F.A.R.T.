import { describe, expect, it } from 'vitest';
import deutsch from '$lib/i18n/deutsch.json';
import english from '$lib/i18n/english.json';
import { localizeStopDisplayName, localizeStopShortName } from './labels';

describe('stop label localization', () => {
	it('localizes curated generic short names', () => {
		expect(localizeStopShortName('Fern', deutsch.stopNames)).toBe('Fern');
		expect(localizeStopShortName('Fern', english.stopNames)).toBe('Long-distance');
		expect(localizeStopShortName('Oberfläche', english.stopNames)).toBe('Surface');
		expect(localizeStopShortName('Vorplatz', english.stopNames)).toBe('Forecourt');
	});

	it('localizes generic words inside display names', () => {
		expect(localizeStopDisplayName('Kronenplatz (Oberfläche), Karlsruhe', english.stopNames)).toBe(
			'Kronenplatz (Surface), Karlsruhe'
		);
		expect(localizeStopDisplayName('Karlsruhe Hauptbahnhof (Vorplatz)', english.stopNames)).toBe(
			'Karlsruhe Central station (Forecourt)'
		);
		expect(localizeStopDisplayName('Bruchsal Bahnhof', english.stopNames)).toBe('Bruchsal Station');
		expect(localizeStopDisplayName('Kronenplatz (Oberfläche), Karlsruhe', deutsch.stopNames)).toBe(
			'Kronenplatz (Oberfläche), Karlsruhe'
		);
	});

	it('keeps proper names unchanged', () => {
		expect(
			localizeStopDisplayName('Marktplatz (Kaiserstraße, Tunnel), Karlsruhe', english.stopNames)
		).toBe('Marktplatz (Kaiserstraße, Tunnel), Karlsruhe');
		expect(localizeStopDisplayName('Willy-Brandt-Pl.', english.stopNames)).toBe('Willy-Brandt-Pl.');
	});
});
