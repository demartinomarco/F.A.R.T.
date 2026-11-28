<script lang="ts">
import { getLineStyle, mutedLineStyle } from '@/styles/lines';
import type { Departure } from '@/kvv-trias/types';

// A badge needs nothing of a departure but its name and vehicle type — the
// sidebar renders badges for lines it has no ride for.
let {
	departure,
	muted = false
}: { departure: Pick<Departure, 'lineName' | 'vehicleType'>; muted?: boolean } = $props();

// A ride the passenger cannot take keeps its line's hue and loses its intensity
// (see mutedLineStyle), so the chip is still that line, only plated.
const style = $derived(muted ? mutedLineStyle(getLineStyle(departure)) : getLineStyle(departure));
// Remove everything after second word, since there often is things like "InterCityExpress", which I don't care about
const lineName = $derived(departure.lineName.trim().split(/\s+/).slice(0, 2).join(' '));
</script>

<div
	class="line-badge flex h-8 w-fit min-w-8 items-center justify-center rounded p-1 text-sm font-bold"
	style="background-color: {style.background}; color: {style.text};"
>
	{lineName}
</div>
