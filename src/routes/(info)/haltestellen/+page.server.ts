import type { PageServerLoad } from './$types';
import { getTranslations } from '$lib/i18n';
import { directoryPlacesForLocale, stops } from '@/server/stops';

export const load: PageServerLoad = ({ locals }) => {
	const t = getTranslations(locals.locale);

	return {
		title: t.directory.pageTitle,
		count: stops.length,
		places: directoryPlacesForLocale(locals.locale)
	};
};
