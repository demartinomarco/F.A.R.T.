// Pre-compresses client assets that SvelteKit's built-in `precompress` step
// skips. The adapter's builder only emits `.gz`/`.br` siblings for a fixed
// extension list (.html .js .mjs .json .css .svg .xml .wasm .txt .md .mdx),
// so e.g. the stops CSV ships uncompressed and the server has to compress it
// on the fly at nginx's (lower) default quality. This script adds the same
// `.gz`/`.br` siblings for the missing types with SvelteKit's own settings
// (brotli text mode, max quality, size hint; gzip level 9), which the
// adapter-node static server (sirv with `gzip: true, brotli: true`) then
// serves automatically based on `Accept-Encoding`.
//
// Runs automatically after `vite build` via the `postbuild` npm script.
import { createReadStream, createWriteStream, existsSync, statSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createBrotliCompress, createGzip, constants } from 'node:zlib';

// Extensions to pre-compress, beyond the ones SvelteKit already covers.
const EXTRA_EXTENSIONS = ['.csv'];

const CLIENT_DIR = join(process.cwd(), 'build', 'client');

async function* walk(dir) {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const abs = join(dir, entry.name);
		if (entry.isDirectory()) yield* walk(abs);
		else yield abs;
	}
}

async function compress(file, format) {
	const source = createReadStream(file);
	const destination = createWriteStream(`${file}.${format}`);
	const compressStream =
		format === 'br'
			? createBrotliCompress({
					params: {
						[constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
						[constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
						[constants.BROTLI_PARAM_SIZE_HINT]: statSync(file).size
					}
				})
			: createGzip({ level: constants.Z_BEST_COMPRESSION });
	await pipeline(source, compressStream, destination);
}

let count = 0;
for await (const file of walk(CLIENT_DIR)) {
	if (!EXTRA_EXTENSIONS.includes(extname(file))) continue;
	if (existsSync(`${file}.gz`) || existsSync(`${file}.br`)) continue;
	await compress(file, 'gz');
	await compress(file, 'br');
	count++;
	console.log(`precompressed ${file.slice(CLIENT_DIR.length + 1)}`);
}
if (count === 0) console.log('precompress: nothing to do');
