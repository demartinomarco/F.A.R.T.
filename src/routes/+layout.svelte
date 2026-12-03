<script lang="ts">
import './layout.css';
import favicon from '$lib/assets/favicon.svg';
import { setLocale } from '$lib/i18n';
import { serializeJsonLd, siteJsonLd } from '$lib/seo/json-ld';

let { data, children } = $props();

// Set the store synchronously during SSR and whenever layout data changes
// svelte-ignore state_referenced_locally
setLocale(data.locale);

// Site-wide `WebSite` and `Organization` entities, shared by every route.
const siteStructuredData = serializeJsonLd(siteJsonLd());
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- serializeJsonLd escapes `<`; this must be raw script markup -->
	{@html siteStructuredData}
</svelte:head>

{@render children()}
