import type { RequestHandler } from '@sveltejs/kit';
import { getDepartures } from '@/kvv-trias';
import { toWireDepartures } from '@/kvv-trias/wire';
import type { EventType } from '@/kvv-trias/types';
import { isKvvTriasError } from '@/kvv-trias/errors';
import { LIMIT_ERROR_MESSAGE, LIMIT_PARAM, parseLimitStrict } from '@/limit-param';
import { parseLinesParam } from '@/lines-param';
import { DEFAULT_STATION } from '@/stops/constants';

function parseEventType(v: string | null): EventType {
	return v === 'arr' ? 'arr' : 'dep';
}

function json(body: unknown, status = 200, headers: HeadersInit = {}) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			'Content-Type': 'application/json',
			...headers
		}
	});
}

export const GET: RequestHandler = async ({ url }) => {
	const stationId = url.searchParams.get('stationId') ?? DEFAULT_STATION;
	const eventType = parseEventType(url.searchParams.get('eventType'));
	// Unlike the page (which normalises a hostile URL into a bounded value, so a
	// bookmark never breaks), the endpoint rejects malformed or out-of-range
	// limits with a 400: this bounds the upstream TRIAS request (doubled for the
	// over-fetch) no matter who calls it. The parser and the bounds live in
	// src/lib/limit-param.ts, shared with the page, so the two cannot drift apart.
	const limit = parseLimitStrict(url.searchParams.get(LIMIT_PARAM));
	// Bounds and normalisation live in src/lib/lines-param.ts, shared with the
	// page. Malformed or unknown names are dropped, never rejected: a bookmarked
	// line KVV renamed must not 400, and a selection the static dataset cannot
	// resolve makes the pipeline fail open (unfiltered fetch).
	const lines = parseLinesParam(url.searchParams);

	if (!stationId.match(/^(de|fr|NL):(\d{5}|S):\d{1,8}$/)) {
		return json(
			{
				ok: false,
				error: {
					code: 'BAD_PARAMS',
					message: 'Invalid stationId'
				}
			},
			400
		);
	}

	if (limit == null) {
		return json(
			{
				ok: false,
				error: {
					code: 'BAD_PARAMS',
					message: LIMIT_ERROR_MESSAGE
				}
			},
			400
		);
	}

	try {
		const departures = await getDepartures(stationId, eventType, limit, lines);

		return json({ ok: true, data: toWireDepartures(departures) }, 200);
	} catch (e) {
		if (isKvvTriasError(e)) {
			// Let client know it can retry (your client retries in 15s)
			const headers: HeadersInit =
				e.code === 'UPSTREAM_TIMEOUT' || e.code.startsWith('UPSTREAM_')
					? { 'Retry-After': '15' }
					: {};

			return json(
				{
					ok: false,
					error: {
						code: e.code,
						message: e.message
					}
				},
				e.status,
				headers
			);
		}

		// Unknown error
		console.error('[departures route] Unhandled error:', e);
		return json(
			{
				ok: false,
				error: {
					code: 'INTERNAL',
					message: 'Internal server error'
				}
			},
			500
		);
	}
};
