<script lang="ts">
import { resolve } from '$app/paths';
import { cn } from '@/utils.js';
import { interpolate, translations } from '$lib/i18n';
import { withQuery } from '@/url-query';
import type { StopMode } from '@/stops/metadata';
import { localizeStopDisplayName, localizeStopShortName } from '@/stops/labels';
import StopModeBadges from '@/components/ui/stop-mode-badges/stop-mode-badges.svelte';

export type StationGroupSwitcherMember = {
	gid: string;
	shortName: string;
	displayName: string;
	modes: StopMode[];
	path: string;
};

let {
	groupName,
	members,
	activeGid,
	query = '',
	activeQuery
}: {
	groupName: string;
	members: StationGroupSwitcherMember[];
	activeGid: string;
	query?: string;
	activeQuery?: string;
} = $props();
</script>

<nav
	aria-label={interpolate($translations.stationGroup.nav, {
		station: localizeStopDisplayName(groupName, $translations.stopNames)
	})}
	class="mb-4 flex flex-wrap items-center gap-x-1 gap-y-1.5 sm:mb-5 sm:gap-x-2"
>
	<ul class="contents">
		{#each members as member (member.gid)}
			{@const active = member.gid === activeGid}
			<li class="max-w-full">
				<a
					href={resolve(withQuery(member.path, active ? (activeQuery ?? query) : query))}
					aria-current={active ? 'page' : undefined}
					class={cn(
						'inline-flex max-w-full flex-wrap items-center gap-x-1 gap-y-0.5 rounded-full border px-1.5 py-0.5 text-[11px] leading-4 outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-[#8f0627] focus-visible:ring-offset-2 sm:px-2 dark:focus-visible:ring-rose-300 dark:focus-visible:ring-offset-slate-950',
						active
							? 'border-[#8f0627] bg-white text-[#7f0623] dark:border-rose-300 dark:bg-slate-900 dark:text-rose-200'
							: 'border-slate-300 bg-white/70 text-slate-800 hover:border-slate-400 hover:bg-white dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-slate-800'
					)}
				>
					{#if active}
						<span class="sr-only">{$translations.stationGroup.current}</span>
					{/if}
					<span class="font-bold break-words"
						>{localizeStopShortName(member.shortName, $translations.stopNames)}</span
					>
					<StopModeBadges
						modes={member.modes}
						class={active ? 'text-[11px] text-[#7f0623] dark:text-rose-200' : 'text-[11px]'}
					/>
				</a>
			</li>
		{/each}
	</ul>
</nav>
