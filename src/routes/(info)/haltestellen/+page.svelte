<script lang="ts">
import { resolve } from '$app/paths';
import { absoluteUrl } from '@/site';
import { STOPS_DIRECTORY_PATH } from '@/stops/slug';
import { interpolate, locale, translations } from '$lib/i18n';

let { data } = $props();

const canonicalUrl = absoluteUrl(STOPS_DIRECTORY_PATH);
const formattedCount = $derived(data.count.toLocaleString($locale === 'de' ? 'de-DE' : 'en-GB'));
const description = $derived(
	interpolate($translations.directory.metaDescription, { count: formattedCount })
);
const ogImageUrl = absoluteUrl('/og-image.png');
</script>

<svelte:head>
	<title>{$translations.directory.title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:title" content={$translations.directory.title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="F.A.R.T." />
	<meta property="og:locale" content={$locale === 'de' ? 'de_DE' : 'en_GB'} />
	<meta property="og:image" content={ogImageUrl} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={$translations.directory.title} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={ogImageUrl} />
</svelte:head>

<div class="max-w-5xl space-y-8">
	<p class="text-sm text-muted-foreground">
		{interpolate($translations.directory.intro, { count: formattedCount })}
	</p>

	<nav aria-labelledby="place-index" class="space-y-3">
		<h2 id="place-index" class="text-lg font-semibold">
			{$translations.directory.placeIndex}
		</h2>
		<ul
			class="flex max-h-72 flex-wrap gap-x-4 gap-y-2 overflow-y-auto rounded-md border border-border p-4 text-sm"
		>
			{#each data.places as place (place.anchor)}
				<li>
					<a class="underline hover:text-foreground" href="#{place.anchor}">{place.name}</a>
				</li>
			{/each}
		</ul>
	</nav>

	<div class="space-y-10">
		{#each data.places as place (place.anchor)}
			<section
				id={place.anchor}
				aria-labelledby="{place.anchor}-title"
				class="scroll-mt-24 space-y-3"
			>
				<header class="border-b border-border pb-2">
					<h2 id="{place.anchor}-title" class="text-xl font-semibold">{place.name}</h2>
					<p class="text-xs text-muted-foreground">
						{interpolate(
							place.stops.length === 1
								? $translations.directory.stopCountOne
								: $translations.directory.stopCount,
							{ count: place.stops.length }
						)}
					</p>
				</header>
				<ul class="grid grid-cols-1 gap-x-8 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
					{#each place.stops as stop (stop.gid)}
						<li class="min-w-0">
							<a
								class="underline decoration-border underline-offset-2 hover:text-foreground"
								href={resolve(stop.path)}
							>
								{stop.displayName}
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
</div>
