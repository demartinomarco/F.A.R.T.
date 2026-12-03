import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { setLocale } from '$lib/i18n';
import { formatTime } from '@/utils';
import { clock } from '$lib/clock.svelte.js';
import DepartureInfo from './departure-info.svelte';
import type { Departure } from '@/kvv-trias/types';

/**
 * The clock is pinned to an exact minute so `roundToNearestMinute` is the
 * identity and every expected string can be derived with the very `formatTime`
 * the row uses — the assertions then hold in any timezone.
 */
const T = new Date('2026-11-27T12:00:00.000Z');
const at = (minsFromT: number) => new Date(T.getTime() + minsFromT * 60_000);

/** A ride that really does arrive `minsFromT` after {@link T}, on time. */
function arrivingIn(minsFromT: number): Departure {
	const when = at(minsFromT);
	return {
		lineName: 'S5',
		direction: ['Bretten'],
		plannedTime: when,
		realTime: when,
		vehicleType: 'rail',
		wagonCount: 1,
		cancelled: false,
		situations: [],
		notServiced: false
	};
}

/** The text of the countdown column a render put on screen. */
function countdownText(rendered: { container: HTMLElement }): string {
	const cell = rendered.container.querySelector('p.w-14');
	if (!(cell instanceof HTMLElement)) throw new Error('row renders no countdown column');
	return (cell.textContent ?? '').trim();
}

beforeEach(() => setLocale('en'));

describe('DepartureInfo countdown keeps counting while the page stays open', () => {
	// The regression: `DepartureInfo` used to capture `new Date()` once into its
	// own state and never move it, so a ride shown as its clock time ("9:45")
	// stayed "9:45" however long the page sat — it only ticked down to "5 min"
	// after a reload. The countdown is a function of "now", so it must follow
	// "now" with no reload. `rerender({ now })` plays the passage of time the
	// same way the board's clock does: it hands the row a later instant.
	it('shows a ride more than ten minutes out as its clock time', () => {
		const rendered = render(DepartureInfo, { departure: arrivingIn(15), now: T });

		expect(countdownText(rendered)).toBe(formatTime(at(15)));
	});

	it('still counts down as it crosses ten minutes, one minute at a time', async () => {
		const rendered = render(DepartureInfo, { departure: arrivingIn(15), now: T });

		// 11 minutes out is still too far for a countdown: clock time.
		await rendered.rerender({ departure: arrivingIn(15), now: at(4) });
		expect(countdownText(rendered)).toBe(formatTime(at(15)));

		// Ten minutes is the first instant it becomes a countdown.
		await rendered.rerender({ departure: arrivingIn(15), now: at(5) });
		expect(countdownText(rendered)).toBe('10 min');

		// The moment the bug reported: ten minutes on the wall, five to go.
		await rendered.rerender({ departure: arrivingIn(15), now: at(10) });
		expect(countdownText(rendered)).toBe('5 min');

		// And it keeps going to "Now".
		await rendered.rerender({ departure: arrivingIn(15), now: at(14) });
		expect(countdownText(rendered)).toBe('1 min');

		await rendered.rerender({ departure: arrivingIn(15), now: at(15) });
		expect(countdownText(rendered)).toBe('Now');
	});
});

describe('the row’s own clock ticks on its own, with nothing passed in', () => {
	// The rows on the real board pass no `now` at all; they fall back to the
	// shared clock. This exercises that production path and fails if the default
	// ever regresses to a frozen `new Date()`. Fake timers stand in for wall time
	// so a ten-minute wait costs nothing.
	beforeEach(() => {
		vi.useFakeTimers({ now: T });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	async function advanceTo(minsFromT: number) {
		await vi.advanceTimersByTimeAsync(minsFromT * 60_000);
		await tick();
	}

	it('walks a fifteen-minute ride down to five minutes without a reload', async () => {
		const rendered = render(DepartureInfo, { departure: arrivingIn(15) });

		expect(countdownText(rendered)).toBe(formatTime(at(15)));

		await advanceTo(10);
		expect(countdownText(rendered)).toBe('5 min');

		await advanceTo(15);
		expect(countdownText(rendered)).toBe('Now');
	});
});

describe('the shared clock', () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: T });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('advances with wall time and reflects it in an effect', async () => {
		expect(clock.getTime()).toBe(T.getTime());

		const rendered = render(DepartureInfo, { departure: arrivingIn(20) });
		expect(countdownText(rendered)).toBe(formatTime(at(20)));

		await vi.advanceTimersByTimeAsync(15 * 60_000);
		await tick();
		expect(countdownText(rendered)).toBe('5 min');
	});

	it('drives the whole board from one interval and stops it with the board', async () => {
		// Nothing is reading the clock yet: no interval is running.
		expect(vi.getTimerCount()).toBe(0);

		const rows = [
			render(DepartureInfo, { departure: arrivingIn(4) }),
			render(DepartureInfo, { departure: arrivingIn(6) }),
			render(DepartureInfo, { departure: arrivingIn(9) })
		];
		await tick();

		// Three rows, still exactly one interval.
		expect(vi.getTimerCount()).toBe(1);

		for (const row of rows) await row.unmount();
		await tick();

		// With the board gone the interval is cleared, not leaked.
		expect(vi.getTimerCount()).toBe(0);
	});
});
