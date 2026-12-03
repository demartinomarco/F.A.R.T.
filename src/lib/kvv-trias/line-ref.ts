import { collectNodes } from './parse';

/**
 * LineRef identities.
 *
 * A TRIAS LineRef looks like `kvv:21003:E:H` (provider, line id, then two
 * direction-ish segments); DDB mirrors the same service as `ddb:920S5:D:H`.
 * The segments after the line id are not a usable direction flag: a departure
 * reports `kvv:21004:E:H`, while a situation restricting itself to that very
 * line writes `kvv:21004:E:H:` — trailing empty segment included — and names
 * the two directions as `…:H` and `…:R`. Provider plus line id is therefore
 * the finest key both sides agree on.
 */

/** Provider + line id of a LineRef, or `''` when there is nothing to key on. */
export function lineIdentity(ref: unknown): string {
	const parts = readRefText(ref)
		.split(':')
		.map((part) => part.trim())
		.filter((part) => part.length > 0);

	if (parts.length < 2) return parts[0] ?? '';
	return `${parts[0]}:${parts[1]}`;
}

/**
 * Line identities a situation restricts itself to, from
 * `Affects/VehicleJourneys`. Empty means the notice names no lines, i.e. it is
 * about the stop or the network as a whole.
 */
export function affectedLineIdentities(affects: unknown): string[] {
	const ids: string[] = [];

	for (const affect of collectNodes(affects)) {
		for (const journeys of collectNodes(field(affect, 'VehicleJourneys'))) {
			for (const journey of collectNodes(field(journeys, 'AffectedVehicleJourney'))) {
				const id = lineIdentity(field(journey, 'LineRef'));
				if (id && !ids.includes(id)) ids.push(id);
			}
		}
	}

	return ids;
}

function field(node: unknown, name: string): unknown {
	return node && typeof node === 'object' ? (node as Record<string, unknown>)[name] : undefined;
}

function readRefText(value: unknown): string {
	if (value == null) return '';
	if (typeof value === 'string' || typeof value === 'number') return String(value);
	return String(field(value, '#text') ?? '');
}
