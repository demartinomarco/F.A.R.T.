import { beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { setLocale } from '$lib/i18n';
import StationGroupSwitcher from './station-group-switcher.svelte';

const members = [
	{
		gid: 'de:08212:90',
		shortName: 'Fern',
		displayName: 'Karlsruhe Hauptbahnhof',
		modes: ['train' as const],
		path: '/karlsruhe-hauptbahnhof'
	},
	{
		gid: 'de:08212:89',
		shortName: 'Vorplatz',
		displayName: 'Karlsruhe Hauptbahnhof (Vorplatz)',
		modes: ['sbahn' as const, 'tram' as const, 'bus' as const],
		path: '/'
	},
	{
		gid: 'de:08212:88',
		shortName: 'Süd',
		displayName: 'Karlsruhe Hauptbahnhof Süd',
		modes: ['bus' as const, 'coach' as const],
		path: '/karlsruhe-hauptbahnhof-sued'
	}
];

describe('StationGroupSwitcher', () => {
	beforeEach(() => {
		setLocale('de');
	});

	it('renders all sibling stops as links with the active stop marked', async () => {
		render(StationGroupSwitcher, {
			groupName: 'Karlsruhe Hauptbahnhof',
			members,
			activeGid: 'de:08212:89',
			query: 'eventType=arr&limit=35',
			activeQuery: 'eventType=arr&limit=35&lines=S1,S4'
		});

		const nav = page.getByRole('navigation', {
			name: 'Haltestellen an Karlsruhe Hauptbahnhof'
		});
		await expect.element(nav).toBeVisible();

		const rail = page.getByRole('link', { name: /^Fern\b/ });
		const forecourt = page.getByRole('link', { name: /Vorplatz/ });
		const south = page.getByRole('link', { name: /Süd/ });

		await expect
			.element(rail)
			.toHaveAttribute('href', '/karlsruhe-hauptbahnhof?eventType=arr&limit=35');
		await expect.element(forecourt).toHaveAttribute('href', '/?eventType=arr&limit=35&lines=S1,S4');
		await expect.element(forecourt).toHaveAttribute('aria-current', 'page');
		await expect.element(rail).toHaveTextContent('Zug');
		await expect.element(forecourt).toHaveTextContent('S-Bahn · Tram · Bus');
		await expect.element(forecourt).toHaveTextContent('Ausgewählt');
		await expect
			.element(south)
			.toHaveAttribute('href', '/karlsruhe-hauptbahnhof-sued?eventType=arr&limit=35');
	});

	it('shows the localized switcher in English', async () => {
		setLocale('en');
		render(StationGroupSwitcher, {
			groupName: 'Karlsruhe Hauptbahnhof',
			members,
			activeGid: 'de:08212:90'
		});

		await expect
			.element(page.getByRole('navigation', { name: 'Stops at Karlsruhe Central station' }))
			.toBeVisible();
		await expect
			.element(page.getByRole('link', { name: /Long-distance Train/ }))
			.toHaveTextContent('Selected');
		await expect.element(page.getByRole('link', { name: /Forecourt/ })).toBeVisible();
	});
});
