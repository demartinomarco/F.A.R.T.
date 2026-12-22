import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

const isMock = process.env.MOCK_API === 'true';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	// Consult https://svelte.dev/docs/kit/integrations
	// for more information about preprocessors
	preprocess: vitePreprocess(),

	kit: {
		// adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto for a list.
		// If your environment is not supported, or you settled on a specific environment, switch out the adapter.
		// See https://svelte.dev/docs/kit/adapters for more information about adapters.
		adapter: adapter(),
		paths: {
			// Always emit root-absolute internal links; relative SSR hrefs can
			// differ from the client-resolved value and cause hydration churn.
			relative: false
		},
		alias: {
			'@/*': './src/lib/'
		},
		files: {
			// Swap server hooks to test mocks during mock builds
			hooks: {
				server: isMock ? 'tests/mocks/hooks.server.ts' : 'src/hooks.server.ts'
			}
		}
	}
};

export default config;
