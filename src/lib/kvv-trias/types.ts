export type EventType = 'dep' | 'arr';

export enum PlatformType {
	Rail = 'rail',
	Bus = 'bus',
	Unknown = 'unknown'
}

export type Platform = {
	type: PlatformType;
	name: string;
};

export type Departure = {
	lineName: string;
	direction: string[];
	plannedTime: Date;
	vehicleType: string;
	realTime: Date | null;
	wagonCount: number;
	cancelled: boolean;
	situations: Disruption[];
	notServiced: boolean;
};

/**
 * A TRIAS/SIRI "PtSituation": a warning or info message from the operator
 * (track closures, diversions, line suspensions, ...).
 */
export type Disruption = {
	situationNumber: string;
	summary: string;
	description: string | null;
	detail: string | null; // raw HTML as supplied by the operator
	priority: number | null;
	scopeType: string | null;
	validFrom: Date | null;
	validUntil: Date | null;
	affectedStopIds: string[];
	/**
	 * Line identities (`provider:lineId`) the notice restricts itself to, read
	 * from `Affects/VehicleJourneys`. 516 of the 608 situations of one
	 * network-wide sweep name lines, while the feed still hangs their references
	 * on every call at the affected stop — so this is what decides which rides a
	 * notice belongs to. Empty means it names no lines and is about the stop or
	 * the network as a whole.
	 */
	affectedLineRefs: string[];
};

/** Machine-readable message from TRIAS, e.g. "stop not served" (code -4030). */
export type StationMessage = {
	code: string;
	text: string;
};

export type PlatformDepartures = {
	platform: Platform;
	departures: Departure[];
};

// Representative data per unique line name, enough for LineIcon to pick the
// right badge colors (which depend on lineName and vehicleType).
export type LineOption = {
	name: string;
	vehicleType: string;
};

export type StationDepartures = {
	stationName: string;
	cityName: string;
	platforms: PlatformDepartures[];
	errorMessages: StationMessage[];
	stationSituations: Disruption[];
};

export type ApiOk<T> = { ok: true; data: T };
export type ApiErr = { ok: false; error: { code: string; message: string } };
export type ApiEnvelope<T> = ApiOk<T> | ApiErr;

export function isApiEnvelope<T>(x: any): x is ApiEnvelope<T> {
	return !!x && typeof x === 'object' && typeof x.ok === 'boolean';
}
