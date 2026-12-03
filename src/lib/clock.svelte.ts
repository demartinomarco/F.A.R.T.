import { createSubscriber } from 'svelte/reactivity';

/** How often the shared clock advances. One second is fine-grained enough for
 *  a departure board to cross every minute boundary without drifting. */
const TICK_MS = 1000;

/**
 * Anything a countdown can read the current instant from: a plain `Date` or the
 * shared {@link clock}. Narrowed to the single method `countdownText` uses, so
 * the two are interchangeable — a test can hand in a fixed `Date`, production
 * hands in the reactive clock.
 */
export interface Clock {
	getTime(): number;
}

// `createSubscriber` starts `start` when the first reactive reader appears and
// runs the returned teardown once the last one is gone, so the whole board
// shares one interval no matter how many rows read the clock.
const subscribe = createSubscriber((update) => {
	const timer = setInterval(update, TICK_MS);
	return () => clearInterval(timer);
});

/**
 * The board's single source of "now".
 *
 * A departure countdown is a function of the current time, so it has to keep
 * counting while the page sits open: a tram shown as its clock time (because it
 * is more than ten minutes away) has to tick down to "5 min" and then "Now"
 * without a reload. Reading `getTime()` from a component's render returns the
 * current instant *and* keeps the shared interval alive; when the last reader is
 * destroyed the interval stops. Outside a reactive context — during SSR, or in a
 * plain function call — `subscribe()` is a no-op, so no timer is ever started on
 * the server.
 *
 * This indirection is also the guard against the bug it was written for: a row
 * must not capture `new Date()` once into its own state and freeze its
 * countdown, and there is no longer a local `now` to do that with — there is
 * only `clock.getTime()`, which cannot stand still.
 */
export const clock: Clock = {
	getTime() {
		subscribe();
		return Date.now();
	}
};
