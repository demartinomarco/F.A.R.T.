import { describe, expect, it } from 'vitest';
import {
	consolidateWagons,
	htmlToPlainText,
	mapStopEventResultToDeparture,
	mergeSituationState
} from './map';
import { PlatformType, type Disruption } from './types';

type RawDeparture = Parameters<typeof consolidateWagons>[0][number];

function makeDeparture(opts: {
	lineRef: string;
	lineName?: string;
	platform?: string;
	platformType?: PlatformType;
	time?: string;
	direction?: string[];
	origin?: string;
	realTime?: string | null;
	wagonCount?: number;
	journeyRef?: string;
	cancelled?: boolean;
	situations?: Disruption[];
	notServiced?: boolean;
}): RawDeparture {
	return {
		lineRef: opts.lineRef,
		origin: opts.origin,
		journeyRef: opts.journeyRef,
		platform: {
			type: opts.platformType ?? PlatformType.Rail,
			name: opts.platform ?? '4'
		},
		departure: {
			lineName: opts.lineName ?? 'S5',
			direction: opts.direction ?? ['Pforzheim Hauptbahnhof'],
			plannedTime: new Date(opts.time ?? '2026-10-30T14:20:00.000Z'),
			realTime: opts.realTime ? new Date(opts.realTime) : null,
			vehicleType: 'rail',
			wagonCount: opts.wagonCount ?? 1,
			cancelled: opts.cancelled ?? false,
			situations: opts.situations ?? [],
			notServiced: opts.notServiced ?? false
		}
	};
}

function rawStopEvent(opts: {
	plannedBay: string;
	lineRef?: string;
	lineName?: string;
	destination?: string;
	time?: string;
	realTime?: string;
	cancelled?: boolean;
}) {
	return {
		StopEvent: {
			ThisCall: {
				CallAtStop: {
					PlannedBay: { Text: opts.plannedBay },
					ServiceDeparture: {
						TimetabledTime: opts.time ?? '2026-10-31T12:15:00Z',
						...(opts.realTime ? { EstimatedTime: opts.realTime } : {})
					}
				}
			},
			Service: {
				LineRef: opts.lineRef ?? 'kvv:22305:E:H',
				PublishedLineName: { Text: opts.lineName ?? 'S5' },
				DestinationText: { Text: opts.destination ?? 'Wörth, Badepark' },
				Mode: { PtMode: 'rail' },
				...(opts.cancelled ? { Cancelled: true } : {})
			}
		}
	};
}

describe('consolidateWagons', () => {
	it('merges the same train reported by different feeds without double counting wagons', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R' }),
			makeDeparture({
				lineRef: 'ddb:920S5:D:H',
				realTime: '2026-10-30T14:21:00.000Z'
			})
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.wagonCount).toBe(1);
		expect(result[0].departure.realTime?.toISOString()).toBe('2026-10-30T14:21:00.000Z');
	});

	it('adds up wagons that share a line ref, even when their destinations differ', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:21001:E:H', direction: ['Heide'], wagonCount: 1 }),
			makeDeparture({ lineRef: 'kvv:21001:E:H', direction: ['Durlach'], wagonCount: 2 })
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.wagonCount).toBe(3);
		expect(result[0].departure.direction).toEqual(['Heide', 'Durlach']);
	});

	it('does not count repeated StopEvents as extra wagons', () => {
		const sameTrain = [
			makeDeparture({ lineRef: 'kvv:22305:E:R' }),
			makeDeparture({ lineRef: 'kvv:22305:E:R' }),
			makeDeparture({ lineRef: 'ddb:920S5:D:H' }),
			makeDeparture({ lineRef: 'ddb:920S5:D:H' })
		];

		for (const departures of [sameTrain, [...sameTrain].reverse()]) {
			const result = consolidateWagons(departures);

			expect(result).toHaveLength(1);
			expect(result[0].departure.wagonCount).toBe(1);
		}
	});

	it('keeps a cancellation reported by one of the duplicated StopEvents', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R' }),
			makeDeparture({ lineRef: 'kvv:22305:E:R', cancelled: true })
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.cancelled).toBe(true);
	});

	it('propagates a cancellation from a DDB mirror to the KVV departure', () => {
		const result = consolidateWagons([
			makeDeparture({
				lineRef: 'kvv:22305:E:H',
				lineName: 'S5',
				platform: '1B',
				direction: ['Wörth, Badepark'],
				origin: 'Pforzheim Hauptbahnhof'
			}),
			makeDeparture({
				lineRef: 'ddb:920S5:D:H',
				lineName: 'S5',
				platform: '',
				platformType: PlatformType.Unknown,
				direction: ['Wörth, Badepark'],
				origin: 'Pforzheim Hauptbahnhof',
				cancelled: true
			})
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.cancelled).toBe(true);
	});

	it('keeps real-time data from a repeated StopEvent without adding a wagon', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R' }),
			makeDeparture({ lineRef: 'kvv:22305:E:R', realTime: '2026-10-30T14:21:00.000Z' })
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.wagonCount).toBe(1);
		expect(result[0].departure.realTime?.toISOString()).toBe('2026-10-30T14:21:00.000Z');
	});

	it('counts distinct journeys with the same destination as separate wagons', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R', journeyRef: 'kvv:22305:E:R:s26:1' }),
			makeDeparture({ lineRef: 'kvv:22305:E:R', journeyRef: 'kvv:22305:E:R:s26:2' })
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.wagonCount).toBe(2);
	});

	it('counts two real S5 units from different origins as separate wagons', () => {
		// Mirrors trias-captures/2x_S5_same_direction.json at 13:22: two KVV S5
		// entries share time, platform and destination but have different
		// origins and JourneyRefs.
		const result = consolidateWagons([
			makeDeparture({
				lineRef: 'kvv:22305:E:R',
				origin: 'Wörth, Badepark',
				journeyRef: 'kvv:22305:E:R:s26:2044'
			}),
			makeDeparture({
				lineRef: 'kvv:22305:E:R',
				origin: 'Knielingen Rheinbergstraße',
				journeyRef: 'kvv:22305:E:R:s26:2045'
			})
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.wagonCount).toBe(2);
	});

	it('counts wagons per provider instead of summing both feeds', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R', wagonCount: 2 }),
			makeDeparture({ lineRef: 'ddb:920S5:D:H', wagonCount: 2 })
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.wagonCount).toBe(2);
	});

	it('merges coupled wagons with different destinations when the feeds are interleaved', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R', direction: ['A'] }),
			makeDeparture({ lineRef: 'ddb:920S5:D:H', direction: ['A'] }),
			makeDeparture({ lineRef: 'ddb:920S5:D:H', direction: ['B'] }),
			makeDeparture({ lineRef: 'kvv:22305:E:R', direction: ['B'] })
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.wagonCount).toBe(2);
		expect(result[0].departure.direction).toEqual(['A', 'B']);
	});

	it('deduplicates destinations that only differ in case or whitespace', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R', direction: ['Pforzheim Hauptbahnhof'] }),
			makeDeparture({ lineRef: 'ddb:920S5:D:H', direction: ['  pforzheim hauptbahnhof  '] })
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.direction).toEqual(['Pforzheim Hauptbahnhof']);
	});

	it('keeps opposite directions on the same line, time and platform separate', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R', direction: ['Pforzheim Hauptbahnhof'] }),
			makeDeparture({ lineRef: 'ddb:920S5:D:H', direction: ['Söllingen'] })
		]);

		expect(result).toHaveLength(2);
	});

	it('keeps departures on different platforms separate', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R', platform: '4' }),
			makeDeparture({ lineRef: 'ddb:920S5:D:H', platform: '3' })
		]);

		expect(result).toHaveLength(2);
	});

	it('keeps departures at different times separate', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R', time: '2026-10-30T14:20:00.000Z' }),
			makeDeparture({ lineRef: 'ddb:920S5:D:H', time: '2026-10-30T14:25:00.000Z' })
		]);

		expect(result).toHaveLength(2);
	});

	it('keeps different lines on the same platform and time separate', () => {
		const result = consolidateWagons([
			makeDeparture({ lineRef: 'kvv:22305:E:R', lineName: 'S5' }),
			makeDeparture({ lineRef: 'ddb:920S4:D:H', lineName: 'S4' })
		]);

		expect(result).toHaveLength(2);
	});

	it('keeps a DDB short-turn entry when only the origin matches', () => {
		const result = consolidateWagons([
			makeDeparture({
				lineRef: 'kvv:21012:E:H',
				lineName: 'S2',
				platform: '3',
				direction: ['Rheinstrandsiedlung'],
				origin: 'Hagsfeld Reitschulschlag',
				time: '2026-10-31T12:44:00.000Z',
				realTime: '2026-10-31T12:44:36.000Z'
			}),
			makeDeparture({
				lineRef: 'ddb:920S2::H',
				lineName: 'S2',
				platform: '',
				platformType: PlatformType.Unknown,
				direction: ['Daxlanden Dornröschenweg'],
				origin: 'Hagsfeld Reitschulschlag (Schleife), Karlsruhe',
				time: '2026-10-31T12:44:18.000Z'
			})
		]);

		expect(result).toHaveLength(2);

		const kvv = result.find((d) => d.departure.direction.includes('Rheinstrandsiedlung'));
		expect(kvv?.platform).toEqual({ type: PlatformType.Rail, name: '3' });
		expect(kvv?.departure.realTime?.toISOString()).toBe('2026-10-31T12:44:36.000Z');
	});

	it('drops a DDB mirror only when origin and destination both match', () => {
		const result = consolidateWagons([
			makeDeparture({
				lineRef: 'kvv:22305:E:H',
				lineName: 'S5',
				platform: '1B',
				direction: ['Wörth, Badepark'],
				origin: 'Pforzheim Hauptbahnhof',
				time: '2026-10-31T12:31:00.000Z'
			}),
			makeDeparture({
				lineRef: 'ddb:920S5:D:H',
				lineName: 'S5',
				platform: '',
				platformType: PlatformType.Unknown,
				direction: ['Wörth, Badepark'],
				origin: 'Pforzheim Hauptbahnhof',
				time: '2026-10-31T12:31:20.000Z',
				realTime: '2026-10-31T12:32:12.000Z'
			})
		]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.realTime?.toISOString()).toBe('2026-10-31T12:32:12.000Z');
	});

	it('picks the closest KVV departure when several match the time window', () => {
		const result = consolidateWagons([
			makeDeparture({
				lineRef: 'kvv:22305:E:H',
				lineName: 'S5',
				platform: '1B',
				direction: ['Wörth, Badepark'],
				origin: 'Pforzheim Hauptbahnhof',
				time: '2026-10-31T12:31:00.000Z'
			}),
			makeDeparture({
				lineRef: 'kvv:22305:E:H',
				lineName: 'S5',
				platform: '1B',
				direction: ['Wörth, Badepark'],
				origin: 'Pforzheim Hauptbahnhof',
				time: '2026-10-31T12:32:20.000Z'
			}),
			makeDeparture({
				lineRef: 'ddb:920S5:D:H',
				lineName: 'S5',
				platform: '',
				platformType: PlatformType.Unknown,
				direction: ['Wörth, Badepark'],
				origin: 'Pforzheim Hauptbahnhof',
				time: '2026-10-31T12:32:10.000Z',
				realTime: '2026-10-31T12:32:40.000Z'
			})
		]);

		expect(result).toHaveLength(2);

		const patched = result.find(
			(d) => d.departure.plannedTime.toISOString() === '2026-10-31T12:32:20.000Z'
		);
		const untouched = result.find(
			(d) => d.departure.plannedTime.toISOString() === '2026-10-31T12:31:00.000Z'
		);

		expect(patched?.departure.realTime?.toISOString()).toBe('2026-10-31T12:32:40.000Z');
		expect(untouched?.departure.realTime).toBeNull();
	});

	it('keeps an opposite-direction DDB departure at the same minute', () => {
		const result = consolidateWagons([
			makeDeparture({
				lineRef: 'kvv:21012:E:H',
				lineName: 'S2',
				platform: '3',
				direction: ['Rheinstetten'],
				origin: 'Spöck Richard-Hecht-Schule',
				time: '2026-10-31T12:34:00.000Z'
			}),
			makeDeparture({
				lineRef: 'ddb:920S2::R',
				lineName: 'S2',
				platform: '',
				platformType: PlatformType.Unknown,
				direction: ['Spöck Richard-Hecht-Schule'],
				origin: 'Mörsch Bach-West',
				time: '2026-10-31T12:34:00.000Z'
			})
		]);

		expect(result).toHaveLength(2);
	});

	it('keeps DDB entries that only share the line and time', () => {
		const result = consolidateWagons([
			makeDeparture({
				lineRef: 'kvv:21012:E:H',
				lineName: 'S2',
				platform: '3',
				direction: ['Rheinstrandsiedlung'],
				origin: 'Hagsfeld Reitschulschlag',
				time: '2026-10-31T12:44:00.000Z'
			}),
			makeDeparture({
				lineRef: 'ddb:920S2::H',
				lineName: 'S2',
				platform: '',
				platformType: PlatformType.Unknown,
				direction: ['Somewhere Else'],
				origin: 'Different Origin',
				time: '2026-10-31T12:44:18.000Z'
			})
		]);

		expect(result).toHaveLength(2);
	});

	it('keeps DDB long-distance services that share a time with a KVV tram', () => {
		const result = consolidateWagons([
			makeDeparture({
				lineRef: 'kvv:22305:E:H',
				lineName: 'S5',
				platform: '1B',
				direction: ['Wörth, Badepark'],
				origin: 'Pforzheim Hauptbahnhof',
				time: '2026-10-31T12:31:00.000Z'
			}),
			makeDeparture({
				lineRef: 'ddb:98X20:P:H',
				lineName: 'ICE 100 InterCityExpress',
				platform: '1B',
				direction: ['Hamburg Hbf'],
				origin: 'Basel SBB',
				time: '2026-10-31T12:31:00.000Z'
			})
		]);

		expect(result).toHaveLength(2);
	});

	it('keeps a unique DDB departure without a KVV counterpart', () => {
		const result = consolidateWagons([
			makeDeparture({
				lineRef: 'kvv:21012:E:H',
				lineName: 'S2',
				time: '2026-10-31T12:44:00.000Z'
			}),
			makeDeparture({
				lineRef: 'ddb:EVS31/S3',
				lineName: 'EVS31/S3',
				platform: '',
				platformType: PlatformType.Unknown,
				direction: ['Bruchsal'],
				origin: 'Karlsruhe',
				time: '2026-10-31T12:58:00.000Z'
			})
		]);

		expect(result).toHaveLength(2);
	});
});

describe('mapStopEventResultToDeparture', () => {
	it.each([
		['Gleis 1(U)', PlatformType.Rail, '1(U)'],
		['1U.', PlatformType.Rail, '1(U)'],
		['1 U', PlatformType.Rail, '1(U)'],
		['1u.', PlatformType.Rail, '1(U)'],
		['1 (U)', PlatformType.Rail, '1(U)'],
		['Gleis 1b', PlatformType.Rail, '1B'],
		['1B', PlatformType.Rail, '1B'],
		['1 b', PlatformType.Rail, '1B'],
		['Gleis 2b', PlatformType.Rail, '2B'],
		['Gleis 4', PlatformType.Rail, '4'],
		['Bstg. 3', PlatformType.Bus, '3'],
		['Bstg.3', PlatformType.Bus, '3']
	])('normalizes platform %s to %s', (plannedBay, type, name) => {
		const mapped = mapStopEventResultToDeparture(rawStopEvent({ plannedBay }));

		expect(mapped?.platform).toEqual({ type, name });
	});

	it('reads the TRIAS Cancelled flag from the Service', () => {
		const cancelled = mapStopEventResultToDeparture(
			rawStopEvent({ plannedBay: 'Gleis 1', cancelled: true })
		);
		const running = mapStopEventResultToDeparture(rawStopEvent({ plannedBay: 'Gleis 1' }));

		expect(cancelled?.departure.cancelled).toBe(true);
		expect(running?.departure.cancelled).toBe(false);
	});

	it('merges the same train from two feeds when only the platform spelling differs', () => {
		const kvv = mapStopEventResultToDeparture(
			rawStopEvent({
				plannedBay: 'Gleis 1(U)',
				lineRef: 'kvv:22305:E:H',
				realTime: '2026-10-31T12:15:12Z'
			})
		);
		const ddb = mapStopEventResultToDeparture(
			rawStopEvent({ plannedBay: '1U.', lineRef: 'ddb:920S5:D:H' })
		);

		const result = consolidateWagons([ddb!, kvv!]);

		expect(result).toHaveLength(1);
		expect(result[0].platform).toEqual({ type: PlatformType.Rail, name: '1(U)' });
		expect(result[0].departure.realTime?.toISOString()).toBe('2026-10-31T12:15:12.000Z');
	});

	it('merges platform suffix case differences such as "Gleis 1b" and "1B"', () => {
		const kvv = mapStopEventResultToDeparture(
			rawStopEvent({
				plannedBay: 'Gleis 1b',
				lineRef: 'kvv:22305:E:H',
				realTime: '2026-10-31T12:31:12Z'
			})
		);
		const ddb = mapStopEventResultToDeparture(
			rawStopEvent({ plannedBay: '1B', lineRef: 'ddb:920S5:D:H' })
		);

		const result = consolidateWagons([kvv!, ddb!]);

		expect(result).toHaveLength(1);
		expect(result[0].platform).toEqual({ type: PlatformType.Rail, name: '1B' });
		expect(result[0].departure.realTime?.toISOString()).toBe('2026-10-31T12:31:12.000Z');
	});
});

function situation(number: string): Disruption {
	return {
		situationNumber: number,
		summary: `summary ${number}`,
		description: null,
		detail: null,
		priority: 2,
		scopeType: 'line',
		validFrom: null,
		validUntil: null,
		affectedStopIds: [],
		affectedLineRefs: []
	};
}

describe('mergeSituationState', () => {
	// Wagon consolidation is the second place the same situation can arrive twice
	// (each unit of a coupled train carries its own reference), and the merge runs
	// across feeds too, so neither the union nor the skipped-stop flag may double
	// up or get lost.

	it('unions the situations of both entries without duplicates', () => {
		const target = makeDeparture({
			lineRef: 'kvv:22305:E:H',
			situations: [situation('A'), situation('SHARED')]
		}).departure;
		const source = makeDeparture({
			lineRef: 'ddb:920S5:D:H',
			situations: [situation('SHARED'), situation('B')]
		}).departure;

		mergeSituationState(target, source);

		expect(target.situations.map((s) => s.situationNumber)).toEqual(['A', 'SHARED', 'B']);
	});

	it('lets "not serviced" win when either entry is flagged', () => {
		const a = makeDeparture({ lineRef: 'kvv:22305:E:H' }).departure;
		const b = makeDeparture({ lineRef: 'ddb:920S5:D:H' }).departure;
		b.notServiced = true;

		mergeSituationState(a, b);
		expect(a.notServiced).toBe(true);

		const c = makeDeparture({ lineRef: 'kvv:22305:E:H' }).departure;
		c.notServiced = true;
		const d = makeDeparture({ lineRef: 'ddb:920S5:D:H' }).departure;

		mergeSituationState(c, d);
		expect(c.notServiced).toBe(true);
	});

	it('does not invent a situation for an entry that has none', () => {
		const target = makeDeparture({ lineRef: 'kvv:22305:E:H' }).departure;
		const source = makeDeparture({ lineRef: 'ddb:920S5:D:H' }).departure;

		mergeSituationState(target, source);

		expect(target.situations).toEqual([]);
	});
});

describe('dropped duplicates keep their situation state', () => {
	// consolidateWagons() runs two drop passes before its own merge loop: repeated
	// StopEvents of one vehicle, and DDB mirrors of a KVV service. Each collapses
	// one entry into another, so each has to carry the warning and the skipped-stop
	// flag over as the cancellation already does — otherwise a ride that skips the
	// stop, or carries a notice, silently boards as a normal one.
	const numbersOf = (departure: { situations: Disruption[] }) =>
		departure.situations.map((s) => s.situationNumber);

	it('keeps the notice of a repeated StopEvent that is collapsed away', () => {
		// TRIAS answers one departure twice, once with an EstimatedTime and once
		// without; either copy may be the one carrying the reference.
		const estimated = makeDeparture({
			lineRef: 'kvv:22305:E:H',
			journeyRef: 'kvv:22305:E:H:j1',
			origin: 'Karlsruhe',
			realTime: '2026-10-30T14:22:00.000Z'
		});
		const timetable = makeDeparture({
			lineRef: 'kvv:22305:E:H',
			journeyRef: 'kvv:22305:E:H:j1',
			origin: 'Karlsruhe',
			notServiced: true,
			situations: [situation('ONLY_ON_OTHER_COPY')]
		});

		const result = consolidateWagons([estimated, timetable]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.notServiced).toBe(true);
		expect(numbersOf(result[0].departure)).toEqual(['ONLY_ON_OTHER_COPY']);
	});

	it('keeps the notice only the DDB mirror of a KVV service reported', () => {
		const kvv = makeDeparture({
			lineRef: 'kvv:22305:E:H',
			journeyRef: 'kvv:22305:E:H:j1',
			origin: 'Karlsruhe Hauptbahnhof',
			direction: ['Wörth Badepark']
		});
		const ddb = makeDeparture({
			lineRef: 'ddb:920S5:D:H',
			journeyRef: 'ddb:920S5:D:H:j1',
			origin: 'Karlsruhe Hauptbahnhof',
			direction: ['Wörth Badepark'],
			notServiced: true,
			situations: [situation('DDB_ONLY')]
		});

		const result = consolidateWagons([kvv, ddb]);

		expect(result).toHaveLength(1);
		expect(result[0].departure.notServiced).toBe(true);
		expect(numbersOf(result[0].departure)).toEqual(['DDB_ONLY']);
	});

	it('does not repeat a notice both duplicates carried', () => {
		const kvv = makeDeparture({
			lineRef: 'kvv:22305:E:H',
			journeyRef: 'kvv:22305:E:H:j1',
			origin: 'Karlsruhe Hauptbahnhof',
			situations: [situation('SHARED')]
		});
		const ddb = makeDeparture({
			lineRef: 'ddb:920S5:D:H',
			journeyRef: 'ddb:920S5:D:H:j1',
			origin: 'Karlsruhe Hauptbahnhof',
			situations: [situation('SHARED')]
		});

		const result = consolidateWagons([kvv, ddb]);

		expect(result).toHaveLength(1);
		expect(numbersOf(result[0].departure)).toEqual(['SHARED']);
	});
});

describe('htmlToPlainText', () => {
	// Situation text is operator HTML. The row dialog and the banner render it as
	// plain text, so anything left over from the conversion shows up verbatim.
	it('decodes the typographic quotes the feed spells stop names with', () => {
		// Observed shape: Ersatzhaltestelle &bdquo;Dreherstraße&ldquo; — with these
		// four missing, the entity text lands on screen.
		expect(htmlToPlainText('&bdquo;Zentrum&ldquo; und &sbquo;Nord&lsquo;')).toBe(
			'„Zentrum“ und ‚Nord‘'
		);
		expect(htmlToPlainText('&rdquo;end&rsquo;')).toBe('”end’');
	});

	it('decodes umlauts and leaves unknown entities alone', () => {
		expect(htmlToPlainText('Haltestelle Gr&ouml;tz &amp; S&uuml;d')).toBe(
			'Haltestelle Grötz & Süd'
		);
		// Guessing at an unknown name would be worse than showing it as sent.
		expect(htmlToPlainText('&fjor;')).toBe('&fjor;');
	});

	it("keeps the operator's line structure and drops the markup", () => {
		const text = htmlToPlainText(
			'<p>Linie 55: Umleitung<br /> wegen Sperrung <span style="color: #c30a37;">der Gartenstraße</span></p><ul><li>Haltestelle entfällt</li></ul>'
		);

		// One newline per break or closed block, no tags, no inline styles, and a
		// list item becomes a bullet.
		expect(text).toBe(
			'Linie 55: Umleitung\nwegen Sperrung der Gartenstraße\n• Haltestelle entfällt'
		);
		expect(text).not.toMatch(/</);
	});

	it('decodes numeric entities and collapses blank lines', () => {
		// 8222/8220 are the decimal form of the German quotes, 252 of ü.
		expect(htmlToPlainText('&#8222;S&#8220; &#252;ber &#928;')).toBe('„S“ über Π');
		expect(htmlToPlainText('<p>a</p>\n\n\n\n<p>b</p>')).toBe('a\n\nb');
	});

	it('drops the editorial signature the EFA desk prefixes to its notices', () => {
		// All six tokens the network ever uses, on both layouts: on its own line or
		// inline before the sentence. Only the Detail field asks for this (see the
		// option); that is where the marker was ever observed.
		const detail = (s: string) => htmlToPlainText(s, { stripEditorialSignature: true });

		for (const token of ['sie', 'eic', 'kue', 'end', 'lou', 'AVG']) {
			expect(detail(`(${token})\nHaltestelle entfällt`)).toBe('Haltestelle entfällt');
			expect(detail(`(${token}) Wegen Bauarbeiten entfällt die Haltestelle`)).toBe(
				'Wegen Bauarbeiten entfällt die Haltestelle'
			);
			// The operator's markup around the marker varies, and a leading <br />
			// leaves the token off the very first index.
			expect(detail(`<p><br />(${token}) <br />Bauarbeiten</p>`)).toBe('Bauarbeiten');
		}
	});

	it('does not strip a leading token from a field that has no signature', () => {
		// Summary and Description are short and their head is content: "(SEV)" there
		// says the notice is about a rail replacement, and eating it would change
		// what the notice claims. The strip is therefore opt-in per field.
		expect(htmlToPlainText('(SEV) Schienenersatzverkehr zwischen Hbf und Durlach')).toBe(
			'(SEV) Schienenersatzverkehr zwischen Hbf und Durlach'
		);
		expect(htmlToPlainText('(sie) Bauarbeiten', {})).toBe('(sie) Bauarbeiten');
	});

	it('leaves parenthesised text that is not a signature alone', () => {
		// Only a short token at the very head is a desk marker; content stays, even
		// where it looks similar.
		expect(htmlToPlainText('(Umleitung) über Durlach')).toBe('(Umleitung) über Durlach');
		expect(htmlToPlainText('Haltestelle (temporär) entfällt')).toBe(
			'Haltestelle (temporär) entfällt'
		);
		expect(htmlToPlainText('(11. Dezember) geänderte Abfahrtszeiten')).toBe(
			'(11. Dezember) geänderte Abfahrtszeiten'
		);
	});

	it('returns null for no text and for input that is not a string', () => {
		expect(htmlToPlainText(null)).toBeNull();
		expect(htmlToPlainText('   ')).toBeNull();
		expect(htmlToPlainText({} as unknown as string)).toBeNull();
	});
});
