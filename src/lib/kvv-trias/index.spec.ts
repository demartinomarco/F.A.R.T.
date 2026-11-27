import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	postXml: vi.fn(),
	extractStopEventResults: vi.fn()
}));

vi.mock('./http', () => ({
	postXml: mocks.postXml
}));

// Hermetic stand-in for the static line-ref dataset: everything except the
// name "unknown" resolves to a deterministic ref pair (both directions).
vi.mock('@/server/stop-lines', () => ({
	resolveLineRefs: (names: string[]) => {
		if (names.length === 0) return null;
		const refs: string[] = [];
		for (const name of names) {
			if (name === 'unknown') return null;
			refs.push(`kvv:90${name}:E:H`, `kvv:90${name}:E:R`);
		}
		return refs;
	}
}));

// Only the DOM-dependent steps are stubbed: the raw events below carry no
// situations and the fake response no provider messages, so both extractors
// stay empty. The pure node-normalisation helper is kept real so map.ts still
// runs its actual logic here; situations themselves are covered against real
// XML in situations.spec.ts.
vi.mock('./parse', async (importOriginal) => {
	const actual = await importOriginal<typeof import('./parse')>();
	return {
		...actual,
		parseTriasXml: vi.fn((xml: string) => xml),
		extractStopEventResults: mocks.extractStopEventResults,
		extractSituationNodes: vi.fn((): unknown[] => []),
		extractErrorMessages: vi.fn((): unknown[] => [])
	};
});

vi.mock('./env', () => ({
	getKvvTriasConfig: () => ({
		apiUrl: 'https://trias.example.test',
		requestorRef: 'test-requestor'
	})
}));

import { getDepartures } from './index';

type RawEventOptions = {
	lineRef?: string;
	lineName?: string;
	time: string;
	realTime?: string;
	bay?: string;
	origin?: string;
	destination?: string;
};

function rawEvent(opts: RawEventOptions) {
	return {
		StopEvent: {
			ThisCall: {
				CallAtStop: {
					PlannedBay: { Text: opts.bay ?? 'Gleis 1' },
					ServiceDeparture: {
						TimetabledTime: opts.time,
						...(opts.realTime ? { EstimatedTime: opts.realTime } : {})
					}
				}
			},
			Service: {
				LineRef: opts.lineRef ?? 'kvv:22305:E:H',
				PublishedLineName: { Text: opts.lineName ?? 'S5' },
				OriginText: { Text: opts.origin ?? 'Pforzheim Hauptbahnhof' },
				DestinationText: { Text: opts.destination ?? 'Wörth, Badepark' },
				Mode: { PtMode: 'rail' }
			}
		}
	};
}

function departuresOf(result: Awaited<ReturnType<typeof getDepartures>>) {
	return result.platforms.flatMap((platform) => platform.departures);
}

describe('getDepartures', () => {
	beforeEach(() => {
		mocks.postXml.mockReset();
		mocks.extractStopEventResults.mockReset();
		mocks.postXml.mockResolvedValue('<Trias />');
	});

	it('over-fetches, merges duplicate StopEvents and slices after sorting', async () => {
		mocks.extractStopEventResults.mockReturnValue([
			// Planned earlier, but real-time estimate pushes it behind the rest.
			rawEvent({ time: '2026-10-31T12:00:00Z', realTime: '2026-10-31T12:30:00Z', bay: '1' }),
			// Same StopEvent once more, without real-time data.
			rawEvent({ time: '2026-10-31T12:00:00Z', bay: '1' }),
			rawEvent({ time: '2026-10-31T12:05:00Z', bay: '1' }),
			rawEvent({ time: '2026-10-31T12:10:00Z', bay: '2' }),
			rawEvent({ time: '2026-10-31T12:15:00Z', bay: '2' }),
			rawEvent({ time: '2026-10-31T12:20:00Z', bay: '2' })
		]);

		const result = await getDepartures('de:08212:89', 'dep', 3);

		const requestXml = mocks.postXml.mock.calls[0]?.[1] as string;
		expect(requestXml).toContain('<NumberOfResults>6</NumberOfResults>');

		const departures = departuresOf(result);
		expect(departures).toHaveLength(3);
		expect(departures.map((departure) => departure.plannedTime.toISOString())).toEqual([
			'2026-10-31T12:05:00.000Z',
			'2026-10-31T12:10:00.000Z',
			'2026-10-31T12:15:00.000Z'
		]);
	});

	it('fills the requested limit from an over-fetched response containing duplicates', async () => {
		const events = Array.from({ length: 10 }, (_, index) => {
			const minutes = String(index * 5).padStart(2, '0');
			return rawEvent({ time: `2026-10-31T12:${minutes}:00Z`, bay: '1' });
		});

		// Every departure is reported twice (with and without EstimatedTime).
		mocks.extractStopEventResults.mockReturnValue([
			...events,
			...events.map((event) => {
				const copy = structuredClone(event);
				copy.StopEvent.ThisCall.CallAtStop.ServiceDeparture.EstimatedTime =
					copy.StopEvent.ThisCall.CallAtStop.ServiceDeparture.TimetabledTime;
				return copy;
			})
		]);

		const result = await getDepartures('de:08212:89', 'dep', 5);

		expect(departuresOf(result)).toHaveLength(5);
	});

	it('limits the total number of departures, not the number per platform', async () => {
		mocks.extractStopEventResults.mockReturnValue([
			rawEvent({ time: '2026-10-31T12:00:00Z', bay: '1' }),
			rawEvent({ time: '2026-10-31T12:01:00Z', bay: '2' }),
			rawEvent({ time: '2026-10-31T12:02:00Z', bay: '3' }),
			rawEvent({ time: '2026-10-31T12:03:00Z', bay: '4' })
		]);

		const result = await getDepartures('de:08212:89', 'dep', 2);

		expect(departuresOf(result)).toHaveLength(2);
		expect(result.platforms).toHaveLength(2);
	});

	it('scales the upstream over-fetch with the requested limit', async () => {
		// The limit is user-controlled (sidebar input / URL), so even the
		// largest accepted value must be over-fetched, not taken literally:
		// merging drops entries, and a short answer would under-deliver
		// below what the user asked to see.
		mocks.extractStopEventResults.mockReturnValue([]);

		await getDepartures('de:08212:89', 'dep', 100);

		const requestXml = mocks.postXml.mock.calls[0]?.[1] as string;
		expect(requestXml).toContain('<NumberOfResults>200</NumberOfResults>');
	});

	describe('line selection (TRIAS LineFilter)', () => {
		it('resolves the selected names to LineRefs in the request', async () => {
			mocks.extractStopEventResults.mockReturnValue([]);

			await getDepartures('de:08212:89', 'dep', 20, ['3', 'S1']);

			const requestXml = mocks.postXml.mock.calls[0]?.[1] as string;
			expect(requestXml).toContain('<LineFilter>');
			expect(requestXml).toContain('<Line><LineRef>kvv:903:E:H</LineRef></Line>');
			expect(requestXml).toContain('<Line><LineRef>kvv:903:E:R</LineRef></Line>');
			expect(requestXml).toContain('<Line><LineRef>kvv:90S1:E:H</LineRef></Line>');
			expect(requestXml).toContain('<Line><LineRef>kvv:90S1:E:R</LineRef></Line>');
			expect(requestXml).toContain('<Exclude>false</Exclude>');
		});

		it('keeps the over-fetch independent of the line selection', async () => {
			mocks.extractStopEventResults.mockReturnValue([]);

			await getDepartures('de:08212:89', 'dep', 3, ['3']);

			const requestXml = mocks.postXml.mock.calls[0]?.[1] as string;
			expect(requestXml).toContain('<NumberOfResults>6</NumberOfResults>');
			expect(requestXml).toContain('<LineFilter>');
		});

		it('fails open (no LineFilter) when a selected name is unknown', async () => {
			mocks.extractStopEventResults.mockReturnValue([]);

			await getDepartures('de:08212:89', 'dep', 20, ['3', 'unknown']);

			const requestXml = mocks.postXml.mock.calls[0]?.[1] as string;
			// The unfiltered request still goes out so the page keeps working.
			expect(requestXml).not.toContain('LineFilter');
		});

		it('sends no LineFilter when nothing is selected', async () => {
			mocks.extractStopEventResults.mockReturnValue([]);

			await getDepartures('de:08212:89', 'dep', 20);

			const requestXml = mocks.postXml.mock.calls[0]?.[1] as string;
			expect(requestXml).not.toContain('LineFilter');
		});
	});
});
