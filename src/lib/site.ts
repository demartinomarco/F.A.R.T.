import { env } from '$env/dynamic/public';

/**
 * Canonical origin for absolute URLs (canonical tags, Open Graph, sitemap).
 *
 * A fixed public origin, not `url.origin`: behind the proxy the request origin
 * can be an internal host, and canonical URLs must always point at the public
 * site. The fallback keeps local builds and deployments without the env var
 * working.
 */
export const SITE_URL = (env.PUBLIC_SITE_URL || 'https://fart.somethings.dev').replace(/\/+$/, '');

/** Builds an absolute URL for a path such as `/karlsruhe-kronenplatz`. */
export function absoluteUrl(path: string): string {
	return new URL(path, `${SITE_URL}/`).href;
}
