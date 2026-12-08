/**
 * Minimal stand-in for `tailwind-variants`' `tv()`, covering the subset the
 * UI components use: a base class string plus one or more variant axes with
 * defaults. The output is a plain concatenation (`base`, then one class group
 * per variant axis in declaration order) — exactly what `tv()` produces for
 * these configs, so the emitted classes are unchanged. Keeping this local
 * saves the ~40 kB (minified) `tailwind-variants` bundle from every page.
 *
 * Conflict resolution between the variant classes and a caller-supplied
 * `class` is left to `cn()` (tailwind-merge), as before.
 */
export function createVariants<V extends Record<string, Record<string, string>>>(config: {
	base?: string;
	variants: V;
	defaultVariants?: { [K in keyof V]?: keyof V[K] };
}) {
	const { base = '', variants } = config;
	const defaultVariants: { [K in keyof V]?: keyof V[K] } = config.defaultVariants ?? {};

	return (props?: { [K in keyof V]?: keyof V[K] | null }) => {
		const classes = [base];
		for (const axis of Object.keys(variants) as (keyof V)[]) {
			const selected = props?.[axis] ?? defaultVariants[axis];
			if (selected == null) continue;
			const cls = (variants[axis] as Record<string, string | undefined>)[selected as string];
			if (cls) classes.push(cls);
		}
		return classes.filter(Boolean).join(' ');
	};
}
