<script lang="ts">
import { resolve } from '$app/paths';
import { page } from '$app/state';
import House from '@lucide/svelte/icons/house';
import RotateCw from '@lucide/svelte/icons/rotate-cw';
import { translations } from '$lib/i18n';
import { Button } from '$lib/components/ui/button/index.js';
import { STOPS_DIRECTORY_PATH } from '@/stops/slug';
import { popularStops } from '@/stops/popular';

// This is the root error boundary, so it also covers the main page. When the
// crash happens on `/` itself a "home" link would only reload the page that
// just broke, so offer a reload there — but a 404 at `/` (an invalid
// `?stationId=…`) is not a broken board: a home link drops the bad query and
// lands on the working home page, so it gets the same home icon as every other
// 404. `page.url.pathname` and `resolve('/')` both carry the base path, so the
// comparison is base-safe.
const isNotFound = $derived(page.status === 404);
const isHome = $derived(page.url.pathname === resolve('/') && !isNotFound);
const title = $derived(isNotFound ? $translations.error.notFoundTitle : $translations.error.title);
</script>

<svelte:head>
	<title>{title} | F.A.R.T.</title>
	<meta name="robots" content="noindex,follow" />
</svelte:head>

<div
	class="sticky top-0 z-10 flex items-center justify-between gap-3 bg-[#a8082e] px-4 py-3 shadow-sm"
>
	<div class="flex min-w-0 items-center gap-2">
		{#if isHome}
			<Button
				variant="ghost"
				size="icon"
				class="size-9 shrink-0 text-white"
				onclick={() => window.location.reload()}
			>
				<RotateCw class="size-6" />
				<span class="sr-only">{$translations.error.reload}</span>
			</Button>
		{:else}
			<Button variant="ghost" size="icon" class="size-9 shrink-0 text-white" href={resolve('/')}>
				<House class="size-6" />
				<span class="sr-only">{$translations.error.home}</span>
			</Button>
		{/if}

		<h1 class="truncate text-2xl font-bold text-white">{title}</h1>
	</div>
</div>

<main class="mx-auto max-w-3xl space-y-6 p-4">
	{#if isNotFound}
		<p class="text-sm text-slate-600 dark:text-slate-400">
			{$translations.error.notFoundMessage}
		</p>

		<nav aria-labelledby="popular-stops-heading" class="space-y-2">
			<h2 id="popular-stops-heading" class="text-lg font-semibold">
				{$translations.error.popularStops}
			</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400">
				{$translations.error.popularStopsHint}
			</p>
			<ul class="flex flex-wrap gap-2">
				{#each popularStops as stop (stop.path)}
					<li>
						<a
							class="inline-block rounded-md border border-slate-300 px-3 py-1.5 text-sm underline decoration-slate-300 underline-offset-2 hover:border-[#a8082e] hover:text-[#a8082e] dark:border-slate-700 dark:decoration-slate-600 dark:hover:border-red-400 dark:hover:text-red-400"
							href={resolve(stop.path)}
						>
							{stop.label}
						</a>
					</li>
				{/each}
			</ul>
		</nav>

		<div class="flex flex-wrap gap-2">
			<Button href={resolve(STOPS_DIRECTORY_PATH)}>{$translations.error.backToStops}</Button>
			<Button variant="outline" href={resolve('/')}>{$translations.error.home}</Button>
		</div>
	{:else}
		<p>{$translations.error.genericMessage}</p>
		<div class="flex flex-wrap gap-2">
			<Button href={resolve('/')}>{$translations.error.home}</Button>
		</div>
	{/if}
</main>
