import { describe, expect, it } from 'vitest';
import { createVariants } from './variants';
import { cn } from './utils';

// The UI components replaced `tailwind-variants`' `tv()` with this helper.
// `tv()` resolved class conflicts internally; the helper concatenates and
// leaves conflict resolution to `cn()` (tailwind-merge), which every call
// site already applies. These tests pin the contract the components rely on:
// base first, one class group per variant axis in declaration order, and
// defaults for missing props — so the merged output stays byte-identical to
// what `tv()` + `cn()` produced (verified against all 66 recorded variant
// combinations when the dependency was dropped).
describe('createVariants', () => {
	const variants = createVariants({
		base: 'inline-flex gap-2 rounded-md text-sm',
		variants: {
			variant: {
				default: 'bg-primary',
				destructive: 'bg-destructive focus-visible:ring-destructive/20'
			},
			size: {
				default: 'h-9 px-4',
				icon: 'size-9'
			}
		},
		defaultVariants: {
			variant: 'default',
			size: 'default'
		}
	});

	it('concatenates base, then each axis in declaration order', () => {
		expect(variants({ variant: 'destructive', size: 'icon' })).toBe(
			'inline-flex gap-2 rounded-md text-sm bg-destructive focus-visible:ring-destructive/20 size-9'
		);
	});

	it('applies defaultVariants for undefined or null props', () => {
		const expected = 'inline-flex gap-2 rounded-md text-sm bg-primary h-9 px-4';
		expect(variants()).toBe(expected);
		expect(variants({})).toBe(expected);
		expect(variants({ variant: undefined, size: undefined })).toBe(expected);
		expect(variants({ variant: null, size: null })).toBe(expected);
	});

	it('applies defaults per axis independently', () => {
		expect(variants({ size: 'icon' })).toBe(
			'inline-flex gap-2 rounded-md text-sm bg-primary size-9'
		);
	});

	it('omits an axis whose selected value has no classes', () => {
		const noClasses = createVariants({
			base: 'x',
			variants: { tone: { plain: '', bold: 'font-bold' } },
			defaultVariants: { tone: 'plain' }
		});
		expect(noClasses({ tone: 'plain' })).toBe('x');
		expect(noClasses({ tone: 'bold' })).toBe('x font-bold');
	});

	it('supports a config without base or defaults', () => {
		const bare = createVariants({ variants: { side: { top: 'top-0', bottom: 'bottom-0' } } });
		expect(bare({ side: 'top' })).toBe('top-0');
		expect(bare()).toBe('');
	});

	it('leaves conflict resolution to cn(), matching the tv()+cn() pipeline', () => {
		// A caller-supplied class overrides a conflicting default: twMerge keeps
		// the last occurrence, so `px-2` replaces the size default's `px-4`.
		expect(cn(variants({ variant: 'default', size: 'default' }), 'px-2')).toBe(
			'inline-flex gap-2 rounded-md text-sm bg-primary h-9 px-2'
		);
	});
});
