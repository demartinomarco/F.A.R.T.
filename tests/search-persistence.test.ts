import { expect, test } from '@playwright/test';

test.use({ locale: 'de-DE' });

test.describe('search state persistence', () => {
	test('updates the searchbar stop suffix when switching language live', async ({
		page,
		context
	}) => {
		await context.addCookies([{ name: 'locale', value: 'de', url: 'http://127.0.0.1:4173' }]);
		await page.goto('/karlsruhe-kronenplatz');

		const trigger = page.getByRole('combobox');
		await expect(trigger).toHaveAttribute('aria-label', 'Kronenplatz (Oberfläche), Karlsruhe');

		await page.locator('[data-sidebar="trigger"]').click();
		await expect(page.locator('[data-slot="sidebar"]')).toHaveAttribute('data-state', 'expanded');
		await page.getByRole('button', { name: 'Deutsch' }).click();
		await page.locator('[data-slot="select-item"][data-value="en"]').click();

		await expect(trigger).toHaveAttribute('aria-label', 'Kronenplatz (Surface), Karlsruhe');
		await expect(trigger).toContainText('Kronenplatz (Surface), Karlsruhe');
		await expect(trigger).not.toContainText('Oberfläche');
	});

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

	test('clears location loading when typing supersedes geolocation', async ({ page, context }) => {
		await context.grantPermissions(['geolocation']);
		await page.addInitScript(() => {
			navigator.geolocation.getCurrentPosition = (success, error) => {
				(
					window as unknown as {
						__pendingGeo?: {
							success: PositionCallback;
							error: PositionErrorCallback;
						};
					}
				).__pendingGeo = { success, error };
			};
		});
		await page.goto('/');

		await page.getByRole('combobox').click();
		await page.getByText('Haltestellen in der Nähe').click();
		await expect(page.getByRole('status')).toBeVisible();

		await page.getByPlaceholder('Haltestelle suchen...').fill('durlach');
		const group = page.getByRole('group', { name: 'Karlsruhe-Durlach' });
		await expect(group).toBeVisible();
		await expect(page.getByRole('status')).toHaveCount(0);

		await page.evaluate(() => {
			(
				window as unknown as {
					__pendingGeo?: { error: (value: { code: number; message: string }) => void };
				}
			).__pendingGeo?.error({ code: 3, message: 'timeout' });
		});
		await expect(group).toBeVisible();
		await expect(page.getByRole('status')).toHaveCount(0);
		await expect(page.getByText('Standort konnte nicht bestimmt werden.')).toHaveCount(0);
	});

	test('does not let a delayed permission check overwrite a typed query', async ({ page }) => {
		await page.addInitScript(() => {
			const testWindow = window as unknown as {
				__resolvePermission?: (state: PermissionState) => void;
				__geoCalls?: number;
			};
			testWindow.__geoCalls = 0;
			navigator.permissions.query = () =>
				new Promise((resolve) => {
					testWindow.__resolvePermission = (state) => resolve({ state } as PermissionStatus);
				});
			navigator.geolocation.getCurrentPosition = (success) => {
				testWindow.__geoCalls = (testWindow.__geoCalls ?? 0) + 1;
				success({ coords: { latitude: 49.0069, longitude: 8.4037 } } as GeolocationPosition);
			};
		});
		await page.goto('/');

		await page.getByRole('combobox').click();
		await page.getByPlaceholder('Haltestelle suchen...').fill('durlach');
		const group = page.getByRole('group', { name: 'Karlsruhe-Durlach' });
		await expect(group).toBeVisible();

		await page.evaluate(() => {
			(
				window as unknown as { __resolvePermission?: (state: PermissionState) => void }
			).__resolvePermission?.('granted');
		});
		await expect(group).toBeVisible();
		expect(
			await page.evaluate(() => (window as unknown as { __geoCalls?: number }).__geoCalls ?? 0)
		).toBe(0);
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
