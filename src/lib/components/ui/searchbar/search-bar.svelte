<script lang="ts">
import CheckIcon from '@lucide/svelte/icons/check';
import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
import MapPinIcon from '@lucide/svelte/icons/map-pin';
import ListIcon from '@lucide/svelte/icons/list';
import { resolve } from '$app/paths';
import * as Command from '@/components/ui/command';
import * as Popover from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { cn } from '@/utils.js';
import { Spinner } from '$lib/components/ui/spinner/index.js';
import StopModeBadges from '@/components/ui/stop-mode-badges/stop-mode-badges.svelte';
import { interpolate, translations } from '$lib/i18n';
import {
	getSelectedStopItem,
	checkGeolocationPermission,
	getCurrentLocation,
	fetchDefaultStops
} from './search-bar';
import { formatDistance } from '$lib/utils';
import { searchStops } from '@/stops-search';
import type { GeoPoint, SearchResult, SearchStopResult } from '@/stops-search/types';
import { STOPS_DIRECTORY_PATH } from '@/stops/slug';
import { localizeStopDisplayName, localizeStopShortName } from '@/stops/labels';

let {
	selectedId = $bindable(),
	selectedValue = $bindable(),
	selectedPath = '/',
	selectedGeo = null
}: {
	selectedId: string;
	selectedValue: string;
	selectedPath?: string;
	selectedGeo?: GeoPoint | null;
} = $props();

let open = $state(false);
let loadingLocation = $state(false);
let locationError = $state(false);

let stops: SearchResult[] = $state([]);
let query = $state('');
let clientLocation = $state<GeoPoint | undefined>();
let triggerRef = $state<HTMLButtonElement>(null!);
let searchSeq = 0;
let locationSeq = 0;

function beginSearch() {
	loadingLocation = false;
	locationError = false;
	return ++searchSeq;
}

function findStopResult(results: SearchResult[], id: string): SearchStopResult | undefined {
	for (const result of results) {
		if (result.type === 'stop') {
			if (result.value === id) return result;
		} else {
			const child = result.children.find((entry) => entry.value === id);
			if (child) return child;
		}
	}
	return undefined;
}

async function loadDefaultStops() {
	const seq = beginSearch();
	const shouldLocate = !clientLocation && (await checkGeolocationPermission());
	if (seq !== searchSeq) return;
	if (shouldLocate) {
		await useMyLocation(true);
		return;
	}
	try {
		const next = await fetchDefaultStops(
			selectedId,
			selectedValue,
			clientLocation,
			selectedPath,
			selectedGeo
		);
		if (seq === searchSeq) stops = next;
	} catch {
		// The stops CSV did not load. Keep what is on screen rather than
		// rejecting the open handler; the failed attempt is not cached by
		// the indexer, so the next search or reopen retries the fetch.
	}
}

async function useMyLocation(cache: boolean = false) {
	const seq = beginSearch();
	const locSeq = ++locationSeq;
	loadingLocation = true;
	try {
		const location = await getCurrentLocation(cache);
		if (locSeq !== locationSeq) return;
		clientLocation = location;
		if (seq !== searchSeq) return;
		const next = await fetchDefaultStops(
			selectedId,
			selectedValue,
			clientLocation,
			selectedPath,
			selectedGeo
		);
		if (seq === searchSeq) stops = next;
	} catch {
		if (locSeq !== locationSeq) return;
		if (seq === searchSeq) {
			locationError = true;
			const selected = getSelectedStopItem(
				selectedId,
				selectedValue,
				selectedPath,
				clientLocation,
				selectedGeo
			);
			if (selected && stops.length === 0) stops = [selected];
		}
	} finally {
		if (locSeq === locationSeq) loadingLocation = false;
	}
}

async function updateStops(text: string) {
	if (text.trim().length === 0) {
		await loadDefaultStops();
		return;
	}
	const seq = beginSearch();
	try {
		const next = await searchStops(text, clientLocation);
		if (seq === searchSeq) stops = next;
	} catch {
		// Same policy as loadDefaultStops: a failed fetch keeps the current
		// list on screen (clearing it would claim "no stops found" for a
		// query that was never searched) and the next keystroke retries.
	}
}

function handleOpenChange(isOpen: boolean) {
	// Reopening the popover keeps the user's previous query and results.
	// Default/nearby stops are only loaded when there is no active query.
	if (isOpen && query.trim().length === 0) {
		loadDefaultStops();
	}
}

let prevId = $state(selectedId);
$effect(() => {
	if (selectedId === prevId) return;

	const matchedStop = findStopResult(stops, selectedId);
	if (matchedStop)
		selectedValue = localizeStopDisplayName(matchedStop.label, $translations.stopNames);

	prevId = selectedId;
});
</script>

<Popover.Root bind:open={open} onOpenChange={handleOpenChange}>
	<Popover.Trigger bind:ref={triggerRef}>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="outline"
				class="h-auto min-h-9 w-full max-w-full justify-between gap-2 py-1.5 text-left whitespace-normal sm:w-fit sm:min-w-90"
				role="combobox"
				aria-expanded={open}
				aria-label={selectedValue || $translations.search.placeholder}
			>
				<span class="min-w-0 flex-1 text-left leading-snug break-words dark:text-[#FCFCFC]">
					{selectedValue || $translations.search.placeholder}
				</span>
				<div class="flex shrink-0 items-center gap-1">
					<ChevronsUpDownIcon class="opacity-50" />
				</div>
			</Button>
		{/snippet}
	</Popover.Trigger>

	<Popover.Content
		align="start"
		class="w-[calc(100vw-1.5rem)] max-w-[25rem] min-w-0 p-0 sm:w-[var(--bits-floating-anchor-width)] sm:max-w-none"
	>
		<Command.Root shouldFilter={false}>
			<Command.Input
				placeholder={$translations.search.placeholder}
				value={query}
				oninput={(e) => {
					query = e.currentTarget.value;
					updateStops(query);
				}}
			/>
			<Command.List class="max-h-[min(65vh,420px)]">
				<Command.Item onclick={() => {
						query = '';
						useMyLocation(false);
					}}>
					<div class="flex grow flex-col gap-2">
						<div class="flex grow gap-2">
							<MapPinIcon class="h-4 w-4 opacity-50" />
							<span>{$translations.search.stopsNearBy}</span>
							{#if loadingLocation}
								<Spinner class="ml-auto" />
							{/if}
						</div>
						{#if locationError}
							<p class="text-xs text-muted-foreground">{$translations.search.gpsError}</p>
						{/if}
					</div>
				</Command.Item>
				{#key stops}
					<Command.Group value="stops" heading={$translations.search.resultsTitle}>
						{#if stops.length === 0}
							<span class="block px-2 py-1.5 text-sm text-muted-foreground">
								{$translations.search.noStopsFound}
							</span>
						{/if}
						{#each stops as result (result.type === 'group' ? `group-${result.value}` : `stop-${result.value}`)}
							{#if result.type === 'group'}
								<div
									role="group"
									aria-label={localizeStopDisplayName(result.label, $translations.stopNames)}
									class="py-0.5"
								>
									<div class="flex items-baseline justify-between gap-2 px-2 pt-1.5 pb-0.5">
										<span
											class="min-w-0 text-[11px] leading-snug font-semibold break-words text-slate-700 dark:text-slate-200"
										>
											{localizeStopDisplayName(result.label, $translations.stopNames)}
										</span>
										<span class="shrink-0 text-[11px] text-muted-foreground">
											{interpolate($translations.search.groupCount, {
												count: result.children.length
											})}
										</span>
									</div>
									{#each result.children as stop (stop.value)}
										<Command.LinkItem
											value={stop.value}
											href={resolve(stop.path)}
											class="items-start py-1.5 pr-2 pl-4"
											onSelect={() => (open = false)}
										>
											<CheckIcon
												class={cn(
													'mt-0.5 mr-1 h-4 w-4 shrink-0',
													selectedId !== stop.value && 'opacity-0'
												)}
											/>
											<span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
												<span class="leading-snug break-words"
													>{localizeStopShortName(stop.shortLabel, $translations.stopNames)}</span
												>
												<StopModeBadges modes={stop.modes} />
											</span>
											{#if stop.distanceKm !== undefined}
												<span class="mt-0.5 ml-auto shrink-0 text-xs text-muted-foreground">
													{formatDistance(stop.distanceKm)}
												</span>
											{/if}
										</Command.LinkItem>
									{/each}
								</div>
							{:else}
								<!-- A real anchor: middle-click and open-in-new-tab work, and
								     the crawler sees the same stop URL the server serves. -->
								<Command.LinkItem
									value={result.value}
									href={resolve(result.path)}
									class="items-start py-1.5"
									onSelect={() => (open = false)}
								>
									<CheckIcon
										class={cn(
											'mt-0.5 mr-1 h-4 w-4 shrink-0',
											selectedId !== result.value && 'opacity-0'
										)}
									/>
									<span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
										<span class="leading-snug break-words"
											>{localizeStopDisplayName(result.label, $translations.stopNames)}</span
										>
										<StopModeBadges modes={result.modes} />
									</span>
									{#if result.distanceKm !== undefined}
										<span class="mt-0.5 ml-auto shrink-0 text-xs text-muted-foreground">
											{formatDistance(result.distanceKm)}
										</span>
									{/if}
								</Command.LinkItem>
							{/if}
						{/each}
					</Command.Group>
				{/key}
				<Command.Separator />
				<Command.LinkItem
					value="all-stops"
					href={resolve(STOPS_DIRECTORY_PATH)}
					onSelect={() => (open = false)}
				>
					<ListIcon class="mr-2 h-4 w-4 shrink-0 opacity-70" />
					<span class="flex-1">{$translations.search.allStops}</span>
				</Command.LinkItem>
			</Command.List>
		</Command.Root>
	</Popover.Content>
</Popover.Root>
