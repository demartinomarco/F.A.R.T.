<script lang="ts">
import { translations } from '$lib/i18n';
import LineIcon from '@/components/ui/lineicon/line-icon.svelte';
import { isBusLike } from '@/kvv-trias/vehicle';
import {
	statusColorClass,
	countdownColorClass,
	cancelledTimeClass,
	cancelledStrikeClass,
	plannedTimeStrikeClass,
	fadedRideTextClass,
	fadedRideIconClass,
	runningTextClass,
	countdownText,
	accompanyingStatusText
} from './departure-info';
import * as Dialog from '@/components/ui/dialog/index.js';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import Ban from '@lucide/svelte/icons/ban';
import Bus from '@lucide/svelte/icons/bus';
import TramFront from '@lucide/svelte/icons/tram-front';
import { clock, type Clock } from '$lib/clock.svelte.js';
import type { Departure } from '@/kvv-trias/types';

// `now` defaults to the board's shared, self-ticking clock so a row keeps its
// countdown moving while the page stays open — a tram that was "9:45" becomes
// "5 min" on its own, not only after a reload. A caller may pass its own clock
// (a fixed `Date`, a controllable one in tests); it only has to tell the time.
let { departure, now = clock }: { departure: Departure; now?: Clock } = $props();

// A rail replacement runs as a bus even though the feed reports the mode of the
// replaced line, and `Mode/Name` arrives as `Stadtbus`/`Regionalbus` rather than
// the bare `bus` of `Mode/PtMode` — the shared predicate knows both.
const isBus = $derived(isBusLike(departure.lineName, departure.vehicleType));
const count = $derived(departure.wagonCount);
const status = $derived(accompanyingStatusText(departure, $translations));

// Departure-level situations only; the backend already removes
// station-level ones from the rows (they live in the banner).
// Defensive access: older payloads (e.g. mocked data) may not carry
// the field at all.
const rowSituations = $derived((departure.situations ?? []).filter((s) => !!s?.situationNumber));

// TRIAS reports these separately: Cancelled belongs to the Service (the whole
// trip is off), NotServicedStop to this one CallAtStop (the trip runs but skips
// the stop we are looking at). A cancelled service skips the stop by definition,
// so showing both would state the same thing twice — and "Cancelled" is the
// stronger, better-understood claim, so it wins.
const showsNotServiced = $derived(departure.notServiced && !departure.cancelled);

// A ride that is cancelled and a ride that skips this stop both mean "nothing
// here will take you where you want to go", so both recede in exactly the same
// way: the icon, the badge, the destination and the time step back as one unit.
// The reason does not — "Cancelled" and "does not stop here" stay at full
// strength, because on a row that recedes, the explanation is the one thing the
// passenger still has to be able to read.
const muted = $derived(departure.cancelled || showsNotServiced);

const warningLabel = $derived(
	rowSituations[0]?.summary || $translations.disruption.warningAriaLabel
);
</script>

<div
	data-muted={muted || undefined}
	class="flex items-start justify-between gap-3 px-1 py-2.5 transition-colors hover:bg-slate-200/30 dark:hover:bg-slate-800/40"
>
	<!-- Left Section: Vehicle Icon, Line Badge & Destination Info -->
	<div class="flex min-w-0 items-start gap-2.5">
		<!-- Vehicle Type Indicator with 2x Badge Bubble -->
		<div
			class="relative flex h-7 w-5 shrink-0 items-center justify-center text-slate-600 dark:text-slate-400 {muted
				? fadedRideIconClass
				: ''}"
			title={isBus ? 'Bus' : `${count} Wagon Tram`}
		>
			{#if isBus}
				<Bus class="h-4 w-4 opacity-60 dark:opacity-80" />
			{:else}
				<TramFront class="h-4 w-4 opacity-60 dark:opacity-80" />
				{#if count > 1 && !muted}
					<span
						class="absolute -right-1.5 -bottom-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-slate-600 px-1 text-[8px] leading-none font-bold text-white shadow-xs dark:bg-slate-400 dark:text-slate-950"
					>
						{count}x
					</span>
				{/if}
			{/if}
		</div>

		<!-- Line Badge -->
		<div class="shrink-0">
			<LineIcon departure={departure} muted={muted} />
		</div>

		<!-- Destination Name + Status Text -->
		<div class="flex min-w-0 flex-1 flex-col">
			{#each departure.direction as direction, index (index)}
				<p
					class="truncate text-sm leading-tight font-semibold {muted
						? fadedRideTextClass
						: runningTextClass}"
				>
					{direction}
				</p>
			{/each}

			{#if status.text}
				<div class="mt-1 flex items-center gap-1.5 text-[12px] leading-none font-medium">
					<span class={statusColorClass(departure)} data-tone-color="true">{status.text}</span>
					{#if status.plannedTime}
						<span class="relative inline-block font-normal text-slate-600 dark:text-slate-400">
							<span class={plannedTimeStrikeClass} aria-hidden="true"></span>
							{status.plannedTime}
						</span>
					{/if}
				</div>
			{/if}

			{#if showsNotServiced}
				<!-- Same metrics as the status line above, so the baseline lines up. -->
				<span
					class="mt-1 flex items-center gap-1.5 text-[11px] leading-none font-medium text-slate-600 dark:text-slate-400"
				>
					<Ban class="h-3 w-3 shrink-0" aria-hidden="true" />
					{$translations.disruption.notServiced}
				</span>
			{/if}
		</div>
	</div>

	<!-- Right Section: Departure Countdown / Time + optional warning dialog -->
	<!-- The countdown column has a fixed width so the warning icon sits at the
	     same x position in every row, regardless of the countdown string. -->
	<div class="flex shrink-0 items-center justify-end gap-1.5 self-center pt-0.5">
		{#if rowSituations.length > 0}
			<Dialog.Root>
				<Dialog.Trigger class="block cursor-pointer align-middle" aria-label={warningLabel}>
					<TriangleAlert
						class="h-4 w-4 text-amber-600 transition-colors hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
						aria-hidden="true"
					/>
				</Dialog.Trigger>
				<Dialog.Content class="max-h-[80svh] overflow-y-auto">
					<Dialog.Header>
						<Dialog.Title class="text-base">
							{$translations.disruption.warningAriaLabel}
						</Dialog.Title>
						<Dialog.Description class="sr-only">
							{$translations.disruption.dialogFallback}
						</Dialog.Description>
					</Dialog.Header>
					<!-- The dialog is the card: situations below it are separated by a hairline
					     rather than each getting a box of their own, and every colour comes from
					     the shadcn tokens, so the popup follows the theme in both modes. Amber
					     stays on the icon alone, where it carries the meaning. -->
					<div class="flex flex-col divide-y divide-border">
						{#each rowSituations as situation (situation.situationNumber)}
							<div class="flex items-start gap-2.5 py-3 first:pt-0 last:pb-0">
								<TriangleAlert
									class="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
									aria-hidden="true"
								/>
								<div class="min-w-0">
									<p class="text-sm leading-snug font-semibold text-foreground">
										{situation.summary || situation.description || ''}
									</p>
									{#if situation.description && situation.summary}
										<p class="mt-1 text-xs leading-snug text-muted-foreground">
											{situation.description}
										</p>
									{/if}
									{#if situation.detail}
										<!-- plain text, converted server side -->
										<p
											class="mt-1.5 text-xs leading-snug whitespace-pre-line text-muted-foreground"
										>
											{situation.detail}
										</p>
									{/if}
								</div>
							</div>
						{/each}
					</div>
				</Dialog.Content>
			</Dialog.Root>
		{/if}

		<p
			class="w-14 text-right text-sm font-bold whitespace-nowrap tabular-nums {muted
				? fadedRideTextClass
				: countdownColorClass(departure)}"
			data-tone-color="true"
			title={departure.cancelled ? $translations.departureInfo.cancelled : undefined}
		>
			<!-- The strike bar is positioned with inset-x-0, so it needs a box exactly as
			     wide as the text: hanging it off the <p> would stretch it across the whole
			     fixed-width countdown column, well past a short countdown like "5 min". -->
			<span class={departure.cancelled ? cancelledTimeClass : ''}>
				{#if departure.cancelled}
					<span class={cancelledStrikeClass} aria-hidden="true"></span>
				{/if}
				{countdownText(departure, now, $translations)}
			</span>
		</p>
	</div>
</div>
