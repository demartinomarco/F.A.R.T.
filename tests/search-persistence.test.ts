import { expect, test } from '@playwright/test';

test.use({ locale: 'de-DE' });

test.describe('search state persistence', () => {
	test('keeps the query and results after choosing a station', async ({ page }) => {
		await page.goto('/');

		const trigger = page.getByRole('combobox', { name: /Karlsruhe Hauptbahnhof/ });
		await trigger.click();
		await page.getByPlaceholder('Haltestelle suchen...').fill('durlach');

		const group = page.getByRole('group', { name: 'Karlsruhe-Durlach' });
		await expect(group).toBeVisible();
		await group.getByRole('option', { name: /^Fern\b/ }).click();
		await expect(page).toHaveURL('/karlsruhe-durlach');

		await page.getByRole('combobox', { name: /Karlsruhe-Durlach/ }).click();
		await expect(page.getByPlaceholder('Haltestelle suchen...')).toHaveValue('durlach');
		await expect(page.getByRole('group', { name: 'Karlsruhe-Durlach' })).toBeVisible();
	});

	test('keeps the query and results across closing and reopening the popover', async ({ page }) => {
		await page.goto('/');

		await page.getByRole('combobox', { name: /Karlsruhe Hauptbahnhof/ }).click();
		await page.getByPlaceholder('Haltestelle suchen...').fill('karlsruhe hbf');
		await expect(page.getByRole('group', { name: 'Karlsruhe Hauptbahnhof' })).toBeVisible();

		await page.keyboard.press('Escape');
		await expect(page.getByRole('group', { name: 'Karlsruhe Hauptbahnhof' })).toHaveCount(0);

		await page.getByRole('combobox', { name: /Karlsruhe Hauptbahnhof/ }).click();
		await expect(page.getByPlaceholder('Haltestelle suchen...')).toHaveValue('karlsruhe hbf');
		await expect(page.getByRole('group', { name: 'Karlsruhe Hauptbahnhof' })).toBeVisible();
	});

	test('keeps the query and results after switching sibling stops', async ({ page }) => {
		await page.goto('/');

		await page.getByRole('combobox', { name: /Karlsruhe Hauptbahnhof/ }).click();
		await page.getByPlaceholder('Haltestelle suchen...').fill('karlsruhe hbf');
		await page
			.getByRole('group', { name: 'Karlsruhe Hauptbahnhof' })
			.getByRole('option', { name: /^Vorplatz\b/ })
			.click();

		await page.getByRole('link', { name: /^Fern\b/ }).click();
		await expect(page).toHaveURL('/karlsruhe-hauptbahnhof');

		await page.getByRole('combobox', { name: /Karlsruhe Hauptbahnhof$/ }).click();
		await expect(page.getByPlaceholder('Haltestelle suchen...')).toHaveValue('karlsruhe hbf');
		await expect(page.getByRole('group', { name: 'Karlsruhe Hauptbahnhof' })).toBeVisible();
	});
});
