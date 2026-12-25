import { expect, test } from '@playwright/test';

test.use({ locale: 'de-DE' });

test.describe('station groups and grouped search', () => {
	test('shows the Hbf group switcher on the root page with working sibling links', async ({
		page
	}) => {
		await page.goto('/');

		const switcher = page.getByRole('navigation', {
			name: 'Haltestellen an Karlsruhe Hauptbahnhof'
		});
		await expect(switcher).toBeVisible();

		const forecourt = switcher.getByRole('link', { name: /Vorplatz/ });
		await expect(forecourt).toHaveAttribute('aria-current', 'page');
		await expect(switcher.getByRole('link', { name: /^Fern\b/ })).toHaveAttribute(
			'href',
			'/karlsruhe-hauptbahnhof'
		);
		await expect(switcher.getByRole('link', { name: /Süd/ })).toHaveAttribute(
			'href',
			'/karlsruhe-hauptbahnhof-sued'
		);
	});

	test('keeps arrival and limit view settings when switching sibling stops', async ({ page }) => {
		await page.goto('/karlsruhe-hauptbahnhof?eventType=arr&limit=35');

		const switcher = page.getByRole('navigation', {
			name: 'Haltestellen an Karlsruhe Hauptbahnhof'
		});
		await expect(switcher.getByRole('link', { name: /Vorplatz/ })).toHaveAttribute(
			'href',
			'/?eventType=arr&limit=35'
		);
		await expect(switcher.getByRole('link', { name: /Süd/ })).toHaveAttribute(
			'href',
			'/karlsruhe-hauptbahnhof-sued?eventType=arr&limit=35'
		);
	});

	test('keeps the line filter on the active stop link but drops it for siblings', async ({
		page
	}) => {
		await page.goto('/karlsruhe-hauptbahnhof?eventType=arr&limit=35&lines=S1,S4');

		const switcher = page.getByRole('navigation', {
			name: 'Haltestellen an Karlsruhe Hauptbahnhof'
		});
		await expect(switcher.locator('a[aria-current="page"]')).toHaveAttribute(
			'href',
			'/karlsruhe-hauptbahnhof?eventType=arr&limit=35&lines=S1,S4'
		);
		await expect(switcher.getByRole('link', { name: /Vorplatz/ })).toHaveAttribute(
			'href',
			'/?eventType=arr&limit=35'
		);
	});

	test('search groups Hbf stops and navigates to a child stop', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('combobox').click();
		await page.getByPlaceholder('Haltestelle suchen...').fill('karlsruhe hbf');

		const group = page.getByRole('group', { name: 'Karlsruhe Hauptbahnhof' });
		await expect(group).toBeVisible();
		await expect(group.getByRole('option', { name: /^Fern\b/ })).toBeVisible();
		await expect(group.getByRole('option', { name: /Vorplatz/ })).toBeVisible();
		await expect(group.getByRole('option', { name: /Süd/ })).toBeVisible();

		await group.getByRole('option', { name: /Vorplatz/ }).click();
		await expect(page).toHaveURL('/');
	});

	test('search finds Durlach rail and tram stop as one group', async ({ page }) => {
		await page.goto('/durlach-bahnhof');
		await page.getByRole('combobox').click();
		await page.getByPlaceholder('Haltestelle suchen...').fill('durlach');

		const group = page.getByRole('group', { name: 'Karlsruhe-Durlach' });
		await expect(group).toBeVisible();
		await expect(group.getByRole('option', { name: /^Fern\b/ })).toHaveCount(1);
		await expect(group.getByRole('option', { name: /^Nahverkehr\b/ })).toHaveCount(1);
		await expect(group.getByRole('option', { name: /^Fern\b/ })).toHaveAttribute(
			'href',
			'/karlsruhe-durlach'
		);
	});

	test('GPS results keep curated stations grouped', async ({ page, context }) => {
		await page.goto('/');
		await page.getByRole('combobox').click();
		await context.grantPermissions(['geolocation']);
		await context.setGeolocation({ latitude: 48.993349, longitude: 8.401036 });
		await page.getByText('Haltestellen in der Nähe').click();

		const group = page.getByRole('group', { name: 'Karlsruhe Hauptbahnhof' });
		await expect(group).toBeVisible();
		for (const name of [/^Fern\b/, /^Vorplatz\b/, /^Süd\b/]) {
			const option = group.getByRole('option', { name });
			await expect(option).toBeVisible();
			await expect(option).toContainText(/\d+(?:\.\d+)? (?:m|km)/);
		}
		await expect(page.getByRole('option', { name: /^Vorplatz\b/ })).toHaveCount(1);
	});

	test('shows the distance for the selected stop outside the nearest results', async ({
		page,
		context
	}) => {
		await page.goto('/');
		await page.getByRole('combobox').click();
		await page.getByPlaceholder('Haltestelle suchen...').fill('groetzingen');
		await page.getByRole('option', { name: /Grötzingen Bahnhof/ }).click();
		await expect(page).toHaveURL('/groetzingen');

		await page.keyboard.press('Escape');
		await page.getByRole('combobox', { name: 'Grötzingen Bahnhof' }).click();
		await context.grantPermissions(['geolocation']);
		await context.setGeolocation({ latitude: 48.993349, longitude: 8.401036 });
		await page.getByText('Haltestellen in der Nähe').click();

		const selected = page.getByRole('option', { name: /Grötzingen Bahnhof/ });
		await expect(selected).toBeVisible();
		await expect(selected).toContainText(/\d+\.\d km/);
	});

	test('search finds Grötzingen Bahnhof', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('combobox').click();
		await page.getByPlaceholder('Haltestelle suchen...').fill('grötzingen bahnhof');

		await expect(page.getByRole('option', { name: /Grötzingen Bahnhof/ })).toBeVisible();
	});

	test('localizes curated labels in English search and switcher', async ({ page, context }) => {
		await context.addCookies([{ name: 'locale', value: 'en', url: 'http://127.0.0.1:4173' }]);
		await page.goto('/karlsruhe-kronenplatz');

		await expect(page.getByRole('combobox')).toHaveAttribute(
			'aria-label',
			'Kronenplatz (Surface), Karlsruhe'
		);
		await expect(page.getByRole('navigation', { name: /Karlsruhe Kronenplatz/ })).toBeVisible();
		await expect(page.getByRole('link', { name: /Surface/ })).toBeVisible();
		await expect(page.getByText('Oberfläche')).toHaveCount(0);
	});
});

test.describe('mobile layout', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('keeps the Hbf switcher on one line on a 412px phone', async ({ page }) => {
		await page.setViewportSize({ width: 412, height: 915 });
		await page.goto('/');

		const switcher = page.getByRole('navigation', {
			name: 'Haltestellen an Karlsruhe Hauptbahnhof'
		});
		const links = switcher.getByRole('link');
		await expect(links).toHaveCount(3);
		const tops = await links.evaluateAll((elements) =>
			elements.map((el) => Math.round(el.getBoundingClientRect().top))
		);
		expect(new Set(tops).size).toBe(1);

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth > window.innerWidth + 1
		);
		expect(overflow).toBe(false);
	});

	test('search, grouped results and switcher fit without clipping', async ({ page }) => {
		await page.goto('/');

		const switcher = page.getByRole('navigation', {
			name: 'Haltestellen an Karlsruhe Hauptbahnhof'
		});
		await expect(switcher).toBeVisible();
		const switcherLinks = switcher.getByRole('link');
		await expect(switcherLinks).toHaveCount(3);

		const trigger = page.getByRole('combobox');
		await expect(trigger).toBeVisible();
		const triggerBox = await trigger.boundingBox();
		const triggerText = await trigger
			.locator('span')
			.first()
			.evaluate((el) => ({
				scrollWidth: el.scrollWidth,
				clientWidth: el.clientWidth,
				scrollHeight: el.scrollHeight,
				clientHeight: el.clientHeight
			}));
		expect(triggerText.scrollWidth).toBeLessThanOrEqual(triggerText.clientWidth + 1);
		expect(triggerText.scrollHeight).toBeLessThanOrEqual(triggerText.clientHeight + 1);

		await trigger.click();
		await page.getByPlaceholder('Haltestelle suchen...').fill('karlsruhe hauptbahnhof');

		const popover = page.locator('[data-slot="popover-content"]');
		await expect(popover).toBeVisible();
		const box = await popover.boundingBox();
		expect(box).not.toBeNull();
		expect(triggerBox).not.toBeNull();
		if (!box || !triggerBox) return;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(390);
		expect(Math.abs(box.x - triggerBox.x)).toBeLessThanOrEqual(1);

		const group = page.getByRole('group', { name: 'Karlsruhe Hauptbahnhof' });
		await expect(group).toBeVisible();
		for (const name of [/^Fern\b/, /^Vorplatz\b/, /^Süd\b/]) {
			const link = group.getByRole('option', { name });
			await expect(link).toBeVisible();
			const clipped = await link.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
			expect(clipped).toBe(false);
		}

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth > window.innerWidth + 1
		);
		expect(overflow).toBe(false);
	});
});
