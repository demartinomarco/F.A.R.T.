<script lang="ts">
import { cn } from '@/utils.js';
import type { StopMode } from '@/stops/metadata';
import { translations } from '$lib/i18n';

let {
	modes,
	class: className = ''
}: {
	modes: StopMode[];
	class?: string;
} = $props();
</script>

{#if modes.length > 0}
	<span class={cn('text-[11px] leading-snug text-slate-600 dark:text-slate-300', className)}>
		{#each modes as mode, index (mode)}
			{mode ? `${index > 0 ? ' · ' : ''}${$translations.modes[mode]}` : ''}
		{/each}
	</span>
{/if}
