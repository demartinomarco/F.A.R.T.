import { describe, expect, it } from 'vitest';
import { affectedLineIdentities, lineIdentity } from './line-ref';

describe('lineIdentity', () => {
	// The shapes below are what the feed really sends. A departure and the
	// situation that restricts itself to that very line disagree on everything
	// after the line id, so identity is the only comparable form.
	it('drops the direction segments a line is written with', () => {
		expect(lineIdentity('kvv:21004:E:H')).toBe('kvv:21004');
		expect(lineIdentity('kvv:21004:E:R')).toBe('kvv:21004');
	});

	it('copes with the trailing empty segment of Affects/VehicleJourneys', () => {
		// "kvv:24031:E:H:" is how the same line appears inside a situation.
		expect(lineIdentity('kvv:24031:E:H:')).toBe('kvv:24031');
		expect(lineIdentity('kvv:24031:E:H:')).toBe(lineIdentity('kvv:24031:E:H'));
	});

	it('keeps a mirror feed apart from the feed it mirrors', () => {
		// DDB republishes KVV services under its own refs; treating them as one
		// line would be a guess the data does not support.
		expect(lineIdentity('ddb:920S5:D:H')).toBe('ddb:920S5');
		expect(lineIdentity('ddb:920S5:D:H')).not.toBe(lineIdentity('kvv:21005:E:H'));
	});

	it('reads a text node and degrades to an empty key on anything else', () => {
		expect(lineIdentity({ '#text': 'kvv:21002:E:H' })).toBe('kvv:21002');
		expect(lineIdentity('kvv:21002')).toBe('kvv:21002');
		expect(lineIdentity('')).toBe('');
		expect(lineIdentity(':')).toBe('');
		expect(lineIdentity(null)).toBe('');
		expect(lineIdentity(undefined)).toBe('');
		expect(lineIdentity({})).toBe('');
	});
});

describe('affectedLineIdentities', () => {
	const journey = (ref: string) => ({ LineRef: ref });

	it('collects every affected journey of the response shape', () => {
		// Verbatim shape from the Waldstadt Zentrum capture (one node, two refs
		// per direction).
		const affects = {
			VehicleJourneys: {
				AffectedVehicleJourney: [
					journey('kvv:24031:E:H:'),
					journey('kvv:24031:E:R:'),
					journey('kvv:21001:N:H:'),
					journey('kvv:21001:N:R:')
				]
			}
		};

		expect(affectedLineIdentities(affects)).toEqual(['kvv:24031', 'kvv:21001']);
	});

	it('reads a single affected journey the same way as an array', () => {
		const affects = { VehicleJourneys: { AffectedVehicleJourney: journey('kvv:32945:E:H:') } };

		expect(affectedLineIdentities(affects)).toEqual(['kvv:32945']);
	});

	it('returns nothing when the notice names no lines', () => {
		// A stop-wide notice carries only StopPoints: empty means "not restricted",
		// which the caller must not read as "affects nothing".
		expect(
			affectedLineIdentities({ StopPoints: { AffectedStopPoint: { StopPointRef: 'x' } } })
		).toEqual([]);
		expect(affectedLineIdentities(undefined)).toEqual([]);
		expect(affectedLineIdentities([])).toEqual([]);
		expect(affectedLineIdentities('nonsense')).toEqual([]);
	});

	it('ignores a VehicleJourneys block without usable refs', () => {
		expect(
			affectedLineIdentities({
				VehicleJourneys: [{ AffectedVehicleJourney: [{ LineRef: '' }, {}] }]
			})
		).toEqual([]);
	});
});
