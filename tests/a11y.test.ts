import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const BASE_URL = 'http://127.0.0.1:4173';

// Target full WCAG A, AA, and AAA standards
const WCAG_AAA_TAGS = [
	'wcag2a',
	'wcag2aa',
	'wcag2aaa',
	'wcag21a',
	'wcag21aa',
	'wcag21aaa',
	'wcag22aa',
	'wcag22aaa'
];

// Official KVV line colours are fixed by the operator and cannot reach AAA,
// so line badges are checked against WCAG AA contrast instead (see below)
const MIN_AA_CONTRAST = 4.5;

// Semantic departure tones (green/yellow/red) only guarantee AA contrast.
// Everything else on the page still has to pass AAA.
const TONE_COLOR_SELECTOR = '[data-tone-color]';

const WCAG_AA_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// A row the passenger cannot board — the ride is cancelled or runs past this
// stop — is deliberately translucent, and translucency has an arithmetic ceiling:
// CSS blends an element toward its backdrop in sRGB, so at 60% not even pure
// black exceeds 5.7:1 on the light board. AAA is out of reach for a faded row
// there by construction, so it is held to AA instead — the same accommodation the
// fixed KVV line colours and the semantic tones already make. Everything else on
// the board still has to pass AAA, and the fade itself is asserted below, so the
// exemption cannot be claimed by a row that is not faded.
const MUTED_ROW_SELECTOR = '[data-muted]';

const themes = ['light', 'dark'] as const;

function hasDarkClass(htmlClass: string | null | undefined): boolean {
	return (htmlClass ?? '').split(/\s+/).includes('dark');
}

function relativeLuminance([r, g, b]: number[]): number {
	const channel = (value: number) => {
		const c = value / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};

	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(foreground: number[], background: number[]): number {
	const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)].sort(
		(a, b) => b - a
	);

	return (lighter + 0.05) / (darker + 0.05);
}

function parseRgb(color: string): number[] {
	return (color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
}

// axe reports single-character text as "incomplete", so badge contrast is
// measured directly from the computed colours
async function expectLineBadgesMeetAA(page: Page) {
	const badges = await page.locator('.line-badge').evaluateAll((elements) =>
		elements.map((element) => {
			const style = getComputedStyle(element);
			return {
				text: element.textContent?.trim() ?? '',
				color: style.color,
				backgroundColor: style.backgroundColor
			};
		})
	);

	expect(badges.length).toBeGreaterThan(0);

	for (const badge of badges) {
		expect(
			contrastRatio(parseRgb(badge.color), parseRgb(badge.backgroundColor)),
			`line badge "${badge.text}" (${badge.color} on ${badge.backgroundColor})`
		).toBeGreaterThanOrEqual(MIN_AA_CONTRAST);
	}
}

// Departure status labels and countdowns use the semantic tone colours, which
// are only required to meet AA. The rest of the page is still scanned at AAA.
async function expectToneColorsMeetAA(page: Page) {
	const toneCount = await page.locator(TONE_COLOR_SELECTOR).count();
	expect(toneCount).toBeGreaterThan(0);

	const results = await new AxeBuilder({ page })
		.withTags(WCAG_AA_TAGS)
		.include(TONE_COLOR_SELECTOR)
		.analyze();

	expect(results.violations).toEqual([]);
}

// The other half of the trade: a faded row is exempt from AAA only as long as it
// is faded and still readable, so both halves are measured.
async function expectMutedRowsMeetAA(page: Page) {
	expect(await page.locator(MUTED_ROW_SELECTOR).count()).toBeGreaterThan(0);

	const results = await new AxeBuilder({ page })
		.withTags(WCAG_AA_TAGS)
		.include(MUTED_ROW_SELECTOR)
		.analyze();

	expect(results.violations).toEqual([]);
}

async function expectMutedRowsToRecede(page: Page) {
	const { faded, running } = await page.evaluate(() => {
		const destinationOpacity = (row: Element) => {
			const text = row.querySelector('p:not([data-tone-color])');
			return text ? Number(getComputedStyle(text).opacity) : 1;
		};
		const mutedRows = [...document.querySelectorAll('main [data-muted]')];
		const runningRows = mutedRows.flatMap((row) =>
			[...(row.parentElement?.children ?? [])]
				.filter((sibling) => !sibling.hasAttribute('data-muted'))
				.map(destinationOpacity)
		);

		return { faded: mutedRows.map(destinationOpacity), running: runningRows };
	});

	expect(faded.length).toBeGreaterThan(0);
	expect(running.length).toBeGreaterThan(0);

	for (const opacity of faded) {
		expect(opacity).toBeLessThan(Math.min(...running));
	}
}

for (const theme of themes) {
	test.describe(`Accessibility (WCAG AAA - ${theme.toUpperCase()} mode)`, () => {
		test.beforeEach(async ({ context, page }) => {
			// Must match the preview host, otherwise the cookie never reaches the server
			await context.addCookies([
				{
					name: 'theme',
					value: theme,
					url: `${BASE_URL}/`
				}
			]);

			await page.emulateMedia({ colorScheme: theme });
		});

		test(`server renders the ${theme} theme from the cookie`, async ({ browser }) => {
			// JavaScript disabled: the class can only come from the SSR response
			const context = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE_URL });
			await context.addCookies([{ name: 'theme', value: theme, url: `${BASE_URL}/` }]);

			const page = await context.newPage();
			await page.goto('/');

			const htmlClass = await page.locator('html').getAttribute('class');

			await context.close();

			expect(hasDarkClass(htmlClass)).toBe(theme === 'dark');
		});

		test(`main page meets WCAG AAA standard (${theme})`, async ({ page }) => {
			await page.goto('/');
			await page.waitForLoadState('networkidle');

			expect(hasDarkClass(await page.locator('html').getAttribute('class'))).toBe(theme === 'dark');

			const results = await new AxeBuilder({ page })
				.withTags(WCAG_AAA_TAGS)
				// Official line icons are checked at AA below, not AAA
				.exclude('.line-badge')
				// Status/countdown tones are checked at AA below, not AAA
				.exclude(TONE_COLOR_SELECTOR)
				// Rides that will not come here are translucent and checked at AA below
				.exclude(MUTED_ROW_SELECTOR)
				.analyze();

			expect(results.violations).toEqual([]);

			await expectToneColorsMeetAA(page);
			await expectLineBadgesMeetAA(page);
			await expectMutedRowsMeetAA(page);
			await expectMutedRowsToRecede(page);
		});

		test(`about page meets WCAG AAA standard (${theme})`, async ({ page }) => {
			await page.goto('/about');
			await page.waitForLoadState('networkidle');

			const results = await new AxeBuilder({ page }).withTags(WCAG_AAA_TAGS).analyze();

			expect(results.violations).toEqual([]);
		});
	});
}
