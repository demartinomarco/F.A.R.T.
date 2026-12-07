/**
 * A short, stable list for the 404 page. The directory is the complete
 * fallback, but these are the stops visitors most often look for; keeping the
 * list client-safe avoids loading the 2,095-row CSV into the error boundary.
 */
export type PopularStop = {
	label: string;
	path: string;
};

export const popularStops: readonly PopularStop[] = [
	{ label: 'Kronenplatz (Karlsruhe)', path: '/karlsruhe-kronenplatz' },
	{ label: 'Hauptbahnhof (Karlsruhe)', path: '/karlsruhe-hauptbahnhof' },
	{ label: 'Marktplatz (Karlsruhe)', path: '/karlsruhe-marktplatz-pyramide-u' },
	{ label: 'Europaplatz (Karlsruhe)', path: '/karlsruhe-europaplatz' },
	{ label: 'Durlacher Tor (Karlsruhe)', path: '/karlsruhe-durlacher-tor-kit-campus-sued-u' }
];
