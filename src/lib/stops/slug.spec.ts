import { describe, expect, it } from 'vitest';
import {
	assignStopSlugs,
	buildStopSlug,
	formatStopDisplayName,
	pathForStop,
	slugify
} from './slug';

describe('slugify', () => {
	it('expands German umlauts instead of dropping them', () => {
		expect(slugify('Südstraße')).toBe('suedstrasse');
		expect(slugify('Öhringen')).toBe('oehringen');
		expect(slugify('Bühlertal')).toBe('buehlertal');
	});

	it('strips other diacritics and collapses punctuation', () => {
		expect(slugify('Café / Bar & Grill')).toBe('cafe-bar-grill');
		expect(slugify('  (West)  ')).toBe('west');
	});
});

describe('buildStopSlug', () => {
	it('builds place + stop', () => {
		expect(buildStopSlug('Karlsruhe', 'Kronenplatz')).toBe('karlsruhe-kronenplatz');
	});

	it('keeps parenthetical distinctions', () => {
		expect(buildStopSlug('Karlsruhe', 'Kronenplatz (U)')).toBe('karlsruhe-kronenplatz-u');
	});

	it('does not repeat a place the stop name already starts with', () => {
		expect(buildStopSlug('Heilbronn', 'Heilbronn Hauptbahnhof')).toBe('heilbronn-hauptbahnhof');
		expect(buildStopSlug('Baden-Baden', 'Baden-Baden')).toBe('baden-baden');
	});

	it('maps the well-known KVV ids to the expected URLs', () => {
		expect(buildStopSlug('Karlsruhe', 'Kronenplatz')).toBe('karlsruhe-kronenplatz');
		expect(buildStopSlug('Karlsruhe', 'Hauptbahnhof (Vorplatz)')).toBe(
			'karlsruhe-hauptbahnhof-vorplatz'
		);
		expect(buildStopSlug('Karlsruhe', 'Hauptbahnhof')).toBe('karlsruhe-hauptbahnhof');
	});
});

describe('assignStopSlugs', () => {
	it('adds a deterministic suffix when two stops would collide', () => {
		const slugs = assignStopSlugs([
			{ gid: 'a', place_name: 'Karlsruhe', stop_name: 'Kronenplatz' },
			{ gid: 'b', place_name: 'Karlsruhe', stop_name: 'Kronenplatz' },
			{ gid: 'c', place_name: 'Karlsruhe', stop_name: 'Kronenplatz' }
		]);

		expect([...slugs.values()]).toEqual([
			'karlsruhe-kronenplatz',
			'karlsruhe-kronenplatz-2',
			'karlsruhe-kronenplatz-3'
		]);
	});

	it('still produces a slug when both names are empty', () => {
		const slugs = assignStopSlugs([{ gid: 'de:08212:1', place_name: '', stop_name: '' }]);

		expect(slugs.get('de:08212:1')).toBe('stop-de-08212-1');
	});
});

describe('formatStopDisplayName', () => {
	it('uses parentheses for a plain stop name', () => {
		expect(formatStopDisplayName('Karlsruhe', 'Kronenplatz')).toBe('Kronenplatz (Karlsruhe)');
	});

	it('uses a comma when the stop name already has parentheses', () => {
		expect(formatStopDisplayName('Karlsruhe', 'Hauptbahnhof (Vorplatz)')).toBe(
			'Hauptbahnhof (Vorplatz), Karlsruhe'
		);
	});

	it('does not repeat a place the stop name already starts with', () => {
		expect(formatStopDisplayName('Heilbronn', 'Heilbronn Hauptbahnhof')).toBe(
			'Heilbronn Hauptbahnhof'
		);
	});

	it('degrades gracefully without a place or stop', () => {
		expect(formatStopDisplayName('', 'Kronenplatz')).toBe('Kronenplatz');
		expect(formatStopDisplayName('Karlsruhe', '')).toBe('Karlsruhe');
	});
});

describe('pathForStop', () => {
	it('keeps the home stop on / and serves every other stop at its slug', () => {
		expect(pathForStop('de:08212:89', 'karlsruhe-hauptbahnhof-vorplatz')).toBe('/');
		expect(pathForStop('de:08212:80', 'karlsruhe-kronenplatz')).toBe('/karlsruhe-kronenplatz');
	});
});
