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
import { translations } from '$lib/i18n';
import {
	getSelectedStopItem,
	checkGeolocationPermission,
	getCurrentLocation,
	fetchDefaultStops
} from './search-bar';
import { formatDistance } from '$lib/utils';
import { searchStops } from '@/stops-search';
import type { GeoPoint, SearchResult } from '@/stops-search/types';
import { STOPS_DIRECTORY_PATH } from '@/stops/slug';

let { selectedId = $bindable(), selectedValue = $bindable(), selectedPath = '/' } = $props();

let open = $state(false);
let loadingLocation = $state(false);
let locationError = $state(false);

let stops: SearchResult[] = $state([]);
let clientLocation = $state<GeoPoint | undefined>();
let triggerRef = $state<HTMLButtonElement>(null!);

async function loadDefaultStops() {
	if (!clientLocation && (await checkGeolocationPermission())) {
		await useMyLocation(true);
		return;
	}
	try {
		stops = await fetchDefaultStops(selectedId, selectedValue, clientLocation, selectedPath);
	} catch {
		// The stops CSV did not load. Keep what is on screen rather than
		// rejecting the open handler; the failed attempt is not cached by
		// the indexer, so the next search or reopen retries the fetch.
	}
}

async function useMyLocation(cache: boolean = false) {
	loadingLocation = true;
	try {
		clientLocation = await getCurrentLocation(cache);
		locationError = false;
		stops = await fetchDefaultStops(selectedId, selectedValue, clientLocation, selectedPath);
	} catch {
		locationError = true;
		const selected = getSelectedStopItem(selectedId, selectedValue, selectedPath);
		if (selected && stops.length === 0) stops = [selected];
	} finally {
		loadingLocation = false;
	}
}

async function updateStops(text: string) {
	if (text.trim().length === 0) {
		await loadDefaultStops();
		return;
	}
	try {
		stops = await searchStops(text, clientLocation);
	} catch {
		// Same policy as loadDefaultStops: a failed fetch keeps the current
		// list on screen (clearing it would claim "no stops found" for a
		// query that was never searched) and the next keystroke retries.
	}
}

function handleOpenChange(isOpen: boolean) {
	if (isOpen) {
		loadDefaultStops();
	}
}

let prevId = $state(selectedId);
$effect(() => {
	if (selectedId === prevId) return;

	const matchedStop = stops.find((s) => s.value === selectedId);
	if (matchedStop) selectedValue = matchedStop.label;

	prevId = selectedId;
	loadDefaultStops();
});
</script>

<Popover.Root bind:open={open} onOpenChange={handleOpenChange}>
	<Popover.Trigger bind:ref={triggerRef}>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="outline"
				class="w-90 max-w-full justify-between sm:w-fit sm:min-w-90"
				role="combobox"
				aria-expanded={open}
				aria-label={selectedValue || $translations.search.placeholder}
			>
				<span class="truncate dark:text-[#FCFCFC]"
					>{selectedValue || $translations.search.placeholder}</span
				>
				<div class="flex items-center gap-1">
					<ChevronsUpDownIcon class="opacity-50" />
				</div>
			</Button>
		{/snippet}
	</Popover.Trigger>

	<Popover.Content class="w-[var(--bits-floating-anchor-width)] min-w-0 p-0">
		<Command.Root shouldFilter={false}>
			<Command.Input
				placeholder={$translations.search.placeholder}
				oninput={(e) => updateStops(e.currentTarget.value)}
			/>
			<Command.List>
				<Command.Item onclick={() => useMyLocation(false)}>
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
						{#each stops as stop (stop.value)}
							<!-- A real anchor: middle-click and open-in-new-tab work, and
							     the crawler sees the same stop URL the server serves. -->
							<Command.LinkItem
								value={stop.value}
								href={resolve(stop.path)}
								onSelect={() => (open = false)}
							>
								<CheckIcon
									class={cn('mr-2 h-4 w-4 shrink-0', selectedId !== stop.value && 'opacity-0')}
								/>
								<span class="flex-1">{stop.label}</span>
								{#if stop.distanceKm !== undefined}
									<span class="ml-auto shrink-0 text-xs text-muted-foreground">
										{formatDistance(stop.distanceKm)}
									</span>
								{/if}
							</Command.LinkItem>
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
