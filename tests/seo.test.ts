import { expect, test } from '@playwright/test';

test.describe('SEO routes', () => {
	// The indexable default is German; without this the headless browser asks
	// for English and every translated string below would be the English one.
	test.use({ locale: 'de-DE' });

	test('the stop directory exposes every stop and its canonical URL', async ({ page }) => {
		await page.goto('/haltestellen');

		await expect(page).toHaveTitle('Alle Haltestellen im KVV-Gebiet – F.A.R.T.');
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
			'href',
			'https://fart.somethings.dev/haltestellen'
		);
		await expect(page.locator('h1')).toHaveText('Alle Haltestellen');
		await expect(
			page.getByRole('link', { name: 'Kronenplatz (Oberfläche), Karlsruhe', exact: true })
		).toHaveAttribute('href', /\/karlsruhe-kronenplatz$/);
	});

	test('a stop page carries stable metadata and structured data', async ({ page }) => {
		await page.goto('/karlsruhe-kronenplatz');

		await expect(page).toHaveTitle(
			'Kronenplatz (Oberfläche), Karlsruhe – Abfahrten live | F.A.R.T.'
		);
		await expect(page.locator('h1')).toHaveText('Abfahrten am Kronenplatz');
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
			'href',
			'https://fart.somethings.dev/karlsruhe-kronenplatz'
		);

		const jsonLd = (
			await page.locator('script[type="application/ld+json"]').allTextContents()
		).join('\n');
		expect(jsonLd).toContain('"@type":"WebSite"');
		expect(jsonLd).toContain('"@type":"TransitStation"');
		expect(jsonLd).toContain('"identifier":"de:08212:80"');
	});

	test('a known legacy station URL is permanently redirected to its slug', async ({ request }) => {
		const response = await request.get('/?stationId=de:08212:80&eventType=arr&limit=20', {
			maxRedirects: 0
		});

		expect(response.status()).toBe(301);
		expect(response.headers()['location']).toBe('/karlsruhe-kronenplatz?eventType=arr&limit=20');
	});

	test('an unknown stop gets a real 404 with useful escape routes', async ({ page }) => {
		const response = await page.goto('/karlsruhe-does-not-exist');

		expect(response?.status()).toBe(404);
		await expect(page).toHaveTitle('Haltestelle nicht gefunden | F.A.R.T.');
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,follow');
		await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
		await expect(
			page.getByRole('link', { name: 'Alle Haltestellen', exact: true })
		).toHaveAttribute('href', /\/haltestellen$/);
		await expect(page.getByText('Neu laden', { exact: true })).toHaveCount(0);
	});

	test('an unknown station id gets the same 404 page as an unknown slug', async ({ page }) => {
		const response = await page.goto('/?stationId=de:08212:9999999');

		expect(response?.status()).toBe(404);
		await expect(page).toHaveTitle('Haltestelle nicht gefunden | F.A.R.T.');
		await expect(page.locator('h1')).toHaveText('Haltestelle nicht gefunden');
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,follow');
		await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
		await expect(
			page.getByRole('link', { name: 'Alle Haltestellen', exact: true })
		).toHaveAttribute('href', /\/haltestellen$/);
		await expect(page.getByText('Neu laden', { exact: true })).toHaveCount(0);
	});

	test('the sitemap contains the directory and every canonical stop URL', async ({ request }) => {
		const response = await request.get('/sitemap.xml');

		expect(response.status()).toBe(200);
		expect(response.headers()['content-type']).toContain('application/xml');

		const xml = await response.text();
		expect(xml).toContain('https://fart.somethings.dev/');
		expect(xml).toContain('https://fart.somethings.dev/haltestellen');
		expect(xml).toContain('https://fart.somethings.dev/karlsruhe-kronenplatz');
		expect(xml).not.toContain('stationId');
	});
});
