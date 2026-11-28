import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Only the HTTP boundary is mocked. The responses are verbatim captures:
// Karlsruhe Kaiserplatz, a stop served by nothing at all, and Waldstadt
// Zentrum, a stop served by tram 4 whose bus 31 is diverted — the pair that
// shows a -4030 answering a line filter means something else than the same
// code answering an unfiltered request.
const mocks = vi.hoisted(() => ({ postXml: vi.fn() }));

vi.mock('./http', () => ({ postXml: mocks.postXml }));
vi.mock('./env', () => ({
	getKvvTriasConfig: () => ({
		apiUrl: 'https://trias.example.test',
		requestorRef: 'test-requestor'
	})
}));

import { getDepartures, _resetStopProbeCache } from './index';

function capture(name: string): string {
	return readFileSync(
		new URL(`../../../tests/fixtures/trias/${name}.xml`, import.meta.url),
		'utf8'
	);
}

const UNSERVED = () => capture('karlsruhe-kaiserplatz-unserved');
const SERVED_BOARD = () => capture('waldstadt-zentrum-stop-closure');

const requests = () => mocks.postXml.mock.calls.map(([, body]) => String(body));
const filtered = () => requests().filter((body) => body.includes('<LineFilter>')).length;

describe('a -4030 that answers a line filter', () => {
	beforeEach(() => {
		mocks.postXml.mockReset();
		// The probe answer is deliberately cached across getDepartures() calls, so
		// every test has to start from an empty one.
		_resetStopProbeCache();
	});

	it('is not a closure notice when the stop answers without the filter', async () => {
		// Waldstadt Zentrum with bus 31 selected: the filtered answer is the same
		// -4030 Kaiserplatz gives for everything, but unfiltered the stop has a
		// full board. The notice would claim a closed stop and contradict the
		// filter's own empty state, so it is dropped.
		mocks.postXml.mockImplementation((_url: string, body: string) =>
			Promise.resolve(body.includes('<LineFilter>') ? UNSERVED() : SERVED_BOARD())
		);

		const result = await getDepartures('de:08212:408', 'dep', 20, ['31']);

		expect(result.errorMessages).toEqual([]);
		expect(result.stationSituations).toEqual([]);
		expect(filtered()).toBe(1);
		expect(requests().length).toBe(2);
	});

	it('stands as a closure notice when the stop answers nothing at all', async () => {
		mocks.postXml.mockResolvedValue(UNSERVED());

		const result = await getDepartures('de:08212:38', 'dep', 20, ['4']);

		expect(result.errorMessages).toEqual([{ code: '-4030', text: 'STOPEVENT_LOCATIONUNSERVED' }]);
		expect(requests().length).toBe(2);
	});

	it('keeps the notice when the check itself fails', async () => {
		// A network hiccup must not silence a possibly real closure: the message
		// stays, and the passenger sees the warning rather than a bland empty list.
		mocks.postXml
			.mockResolvedValueOnce(UNSERVED())
			.mockRejectedValueOnce(new Error('upstream went away'));

		const result = await getDepartures('de:08212:38', 'dep', 20, ['4']);

		expect(result.errorMessages).toEqual([{ code: '-4030', text: 'STOPEVENT_LOCATIONUNSERVED' }]);
	});

	it('asks nothing extra when the request was not filtered', async () => {
		// Unfiltered, the code is authoritative by definition — no reason to spend
		// a second request on it, and the poll must not start costing double.
		mocks.postXml.mockResolvedValue(UNSERVED());

		const result = await getDepartures('de:08212:38', 'dep', 20);

		expect(result.errorMessages).toEqual([{ code: '-4030', text: 'STOPEVENT_LOCATIONUNSERVED' }]);
		expect(requests().length).toBe(1);
	});

	it('asks nothing extra when the filter matched something', async () => {
		mocks.postXml.mockResolvedValue(SERVED_BOARD());

		const result = await getDepartures('de:08212:408', 'dep', 20, ['4']);

		expect(result.errorMessages).toEqual([]);
		expect(result.platforms.flatMap((p) => p.departures).length).toBeGreaterThan(0);
		expect(requests().length).toBe(1);
	});

	it('asks nothing extra for a selection it could not resolve to LineRefs', async () => {
		// Unknown names fail open: no LineFilter was sent, so whatever answer came
		// back is about the stop as a whole.
		mocks.postXml.mockResolvedValue(UNSERVED());

		const result = await getDepartures('de:08212:38', 'dep', 20, ['Linie 999']);

		expect(result.errorMessages).toEqual([{ code: '-4030', text: 'STOPEVENT_LOCATIONUNSERVED' }]);
		expect(requests().length).toBe(1);
	});
});

describe('the disambiguation probe is not repeated on every poll', () => {
	beforeEach(() => {
		mocks.postXml.mockReset();
		_resetStopProbeCache();
	});

	const answersPerFilterState = (url: string, body: string) =>
		body.includes('<LineFilter>') ? UNSERVED() : SERVED_BOARD();

	const probes = () => requests().filter((body) => !body.includes('<LineFilter>'));

	it('reuses the answer while it is fresh', async () => {
		// The state that triggers the probe — a line the stop does not serve, with
		// the filter left on — is one a rider can sit in while the board polls every
		// 15 s, so a second poll must not spend a second probe on it.
		mocks.postXml.mockImplementation(answersPerFilterState);

		await getDepartures('de:08212:408', 'dep', 20, ['31']);
		expect(requests()).toHaveLength(2);

		await getDepartures('de:08212:408', 'dep', 20, ['31']);

		expect(requests()).toHaveLength(3);
		expect(probes()).toHaveLength(1);
	});

	it('probes each event type on its own', async () => {
		// The departure board's answer says nothing about the arrival one.
		mocks.postXml.mockImplementation(answersPerFilterState);

		await getDepartures('de:08212:408', 'dep', 20, ['31']);
		await getDepartures('de:08212:408', 'arr', 20, ['31']);

		expect(probes()).toHaveLength(2);
	});
});
