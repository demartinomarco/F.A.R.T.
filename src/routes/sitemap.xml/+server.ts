import type { RequestHandler } from '@sveltejs/kit';
import { canonicalPathForStop, stops } from '@/server/stops';
import { STOPS_DIRECTORY_PATH } from '@/stops/slug';
import { SITE_URL } from '@/site';

function escapeXml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&apos;');
}

// One canonical URL per stop, plus the two non-stop pages that belong in the
// index. Redirecting legacy `?stationId` variants never appear here.
export const GET: RequestHandler = () => {
	const paths = new Set<string>(['/', STOPS_DIRECTORY_PATH, '/about']);

	for (const stop of stops) {
		paths.add(canonicalPathForStop(stop));
	}

	const urls = [...paths].sort((a, b) => {
		if (a === '/') return -1;
		if (b === '/') return 1;
		return a.localeCompare(b);
	});

	const body = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		...urls.map(
			(path) => `\t<url><loc>${escapeXml(new URL(path, `${SITE_URL}/`).href)}</loc></url>`
		),
		'</urlset>',
		''
	].join('\n');

	return new Response(body, {
		headers: {
			'Content-Type': 'application/xml; charset=utf-8',
			'Cache-Control': 'public, max-age=3600'
		}
	});
};
