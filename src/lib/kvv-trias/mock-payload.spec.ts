import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { wireToStationDepartures, type WireStationDepartures } from './wire';

// `tests/departures.json` is what a MOCK_API build answers for every stop (see
// tests/mocks/hooks.server.ts). It is a captured `/api/departures` response of
// the default station, not an authored one, and it has to keep up with the wire
// format: the page reads an absent station name as "this stop does not exist",
// so a fixture left behind by a format change makes every mock build — the
// accessibility job among them — render the invalid-station notice instead of a
// board. That is how it rotted once; these checks are the tripwire.
function payload(): WireStationDepartures {
	const raw = JSON.parse(
		readFileSync(new URL('../../../tests/departures.json', import.meta.url), 'utf8')
	) as { ok: boolean; data: WireStationDepartures };

	expect(raw.ok, 'the captured response was an error answer').toBe(true);
	return raw.data;
}

describe('MOCK_API payload (tests/departures.json)', () => {
	it('names the station, so the mocked board is a board', () => {
		// `stationName === ''` is the unknown-station signal; a payload that
		// simply omits it must not be mistaken for one.
		const revived = wireToStationDepartures(payload());

		expect(revived.stationName.length).toBeGreaterThan(0);
		expect(revived.cityName.length).toBeGreaterThan(0);
	});

	it('carries every top-level field of the current wire format', () => {
		const data = payload();

		expect(Object.keys(data).sort()).toEqual([
			'cityName',
			'errorMessages',
			'platforms',
			'situations',
			'stationName',
			'stationSituations'
		]);
	});

	it('has a board to show', () => {
		const { platforms } = wireToStationDepartures(payload());

		expect(platforms.length).toBeGreaterThan(0);
		expect(platforms.flatMap((p) => p.departures).length).toBeGreaterThan(0);
	});

	it('resolves every situation reference against its own dictionary', () => {
		// A dangling ref is dropped silently by the revival, so the warning would
		// just stop appearing rather than fail loudly.
		const data = payload();
		const known = new Set((data.situations ?? []).map((s) => s.situationNumber));

		for (const platform of data.platforms) {
			for (const departure of platform.departures) {
				for (const ref of departure.situationRefs ?? []) {
					expect(known.has(ref), `${ref} is referenced but not delivered`).toBe(true);
				}
			}
		}
	});

	it('revives into departures the UI can render', () => {
		const departures = wireToStationDepartures(payload()).platforms.flatMap((p) => p.departures);

		for (const departure of departures) {
			expect(departure.lineName.length).toBeGreaterThan(0);
			expect(departure.direction.length).toBeGreaterThan(0);
			expect(departure.plannedTime.getTime()).not.toBeNaN();
			if (departure.realTime !== null) {
				expect(departure.realTime.getTime()).not.toBeNaN();
			}
		}
	});

	it('still exercises the rows that need explaining', () => {
		// The point of a busy capture: the cancelled row, the rides that skip the
		// stop and the rows with a warning are what the a11y job and a local
		// `MOCK_API=true pnpm dev` look at. A capture of a quiet stop at a quiet
		// hour silently un-tests all of them.
		const departures = wireToStationDepartures(payload()).platforms.flatMap((p) => p.departures);

		expect(departures.some((d) => d.cancelled)).toBe(true);
		expect(departures.some((d) => d.notServiced)).toBe(true);
		expect(departures.some((d) => d.situations.length > 0)).toBe(true);
	});
});
