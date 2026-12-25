import { searchStops } from '@/stops-search';
import type { GeoPoint, SearchResult, SearchStopResult } from '@/stops-search/types';

export function getSelectedStopItem(
	selectedId: string,
	selectedValue: string,
	selectedPath = '/'
): SearchStopResult | null {
	// Unknown/legacy ids carry no name. Pinning one would put a blank, unlabeled
	// row in the results that only links back to the same invalid URL.
	if (!selectedId || !selectedValue?.trim()) return null;
	return {
		type: 'stop',
		value: selectedId,
		label: selectedValue,
		shortLabel: selectedValue,
		placeName: '',
		stopName: '',
		slug: '',
		path: selectedPath,
		modes: []
	};
}

export async function checkGeolocationPermission(): Promise<boolean> {
	if (typeof navigator === 'undefined' || !('permissions' in navigator)) return false;
	try {
		const permission = await navigator.permissions.query({ name: 'geolocation' });
		return permission.state === 'granted';
	} catch {
		return false;
	}
}

export function getCurrentLocation(cache: boolean = false): Promise<GeoPoint> {
	return new Promise((resolve, reject) => {
		if (typeof navigator === 'undefined' || !navigator.geolocation) {
			reject(new Error('Geolocation unavailable'));
			return;
		}

		navigator.geolocation.getCurrentPosition(
			(pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
			(err) => reject(err),
			{ maximumAge: cache ? 5 * 60 * 1000 : 0, timeout: 10000 }
		);
	});
}

export async function fetchDefaultStops(
	selectedId: string,
	selectedValue: string,
	clientLocation?: GeoPoint,
	selectedPath = '/'
): Promise<SearchResult[]> {
	const selected = getSelectedStopItem(selectedId, selectedValue, selectedPath);

	if (clientLocation) {
		const nearest = await searchStops('', clientLocation);
		const selectedIsGrouped = nearest.some(
			(result) =>
				result.type === 'group' && result.children.some((child) => child.value === selectedId)
		);
		const filteredNearest = nearest.filter(
			(result) => result.type === 'group' || result.value !== selectedId
		);

		// A selected child already has a visible, checked row inside its group.
		// Pinning it again would duplicate the stop and split the station complex.
		return selected && !selectedIsGrouped ? [selected, ...filteredNearest] : filteredNearest;
	}

	return selected ? [selected] : [];
}
