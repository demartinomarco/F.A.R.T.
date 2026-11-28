import type { Departure } from '@/kvv-trias/types';
import { isBusVehicleType, isReplacementBus } from '@/kvv-trias/vehicle';

export interface LineStyle {
	background: string;
	text: string;
}

const SLATE_DARK = '#0f172a';

// Every bus gets the same badge, rail replacements included (see
// src/lib/kvv-trias/vehicle.ts for what counts as a bus).
const BUS_STYLE: LineStyle = { background: '#882287', text: '#fff' };

// Badge for a line the palette does not know: a new tram, a train nobody
// expected. Blue, so it never reads as a real line colour, and light enough to
// survive both themes — the old near-black default was #0f172a, which is
// exactly the dark card and sidebar colour, so an unknown line rendered as a
// black hole. This shade keeps at least 3:1 (WCAG AA non-text contrast) against
// every surface a badge sits on in either theme (asserted in lines.spec.ts) and
// its white text still reaches 4.5:1.
const UNKNOWN_LINE_STYLE: LineStyle = { background: '#2f6fd6', text: '#fff' };

// A ride that will not take anyone anywhere — cancelled, or running past this
// stop — keeps its line colour and loses its intensity. The hue is what tells a
// rider "your line", and a dead departure is still that line; it is the loud KVV
// sign colour that has to step back so the rides someone could board stand out.
//
// Both adjustments happen in the colour rather than in a CSS filter, because a
// `grayscale`/`saturate`/`opacity` filter changes what the rider sees without
// changing the colours the badge contrast test reads. What is computed below is
// what the rider sees, and the AA assertions run on exactly that.

// Half the chroma survives: hue enough to still read as S5 or as the tram purple,
// none of the intensity of a sign colour.
const MUTED_CHROMA = 0.5;

// A receded chip also has to stop glowing — on the dark board prominence *is*
// brightness, so a drained yellow has to come down as well as come apart. 0.16 is
// where white text still clears AA with room (5:1), and it is dark enough that
// every line reads as a plate rather than a light source.
const MUTED_MAX_LUMINANCE = 0.16;

const GAMMA = 2.4;

// sRGB <-> linear light per channel — the transform WCAG's luminance is defined on.
function toLinear(value: number): number {
	return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, GAMMA);
}

function toSrgb(value: number): number {
	return value <= 0.0031308 ? value * 12.92 : 1.055 * Math.pow(value, 1 / GAMMA) - 0.055;
}

function toLinearChannels(hex: string): number[] {
	const digits = hex.replace('#', '');
	const expanded =
		digits.length === 3
			? digits
					.split('')
					.map((digit) => digit + digit)
					.join('')
			: digits;
	return [0, 2, 4].map((offset) =>
		toLinear(parseInt(expanded.slice(offset, offset + 2), 16) / 255)
	);
}

function toHex(channels: number[]): string {
	return `#${channels
		.map((value) =>
			Math.round(toSrgb(value) * 255)
				.toString(16)
				.padStart(2, '0')
		)
		.join('')}`;
}

/** WCAG relative luminance, from linear-light channels. */
function luminance(channels: number[]): number {
	return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/**
 * Pulls a colour `keep` of the way toward its own grey — every linear-light channel
 * toward the colour's luminance. That leaves the luminance exactly where it was:
 * WCAG's weights sum to 1, so averaging each channel toward the weighted average of
 * all three cannot move it. Contrast ratio is a function of luminance alone, so the
 * drain cannot cost the badge any contrast; what is left is the hue, weaker.
 */
function drainChroma(hex: string, keep: number): string {
	const channels = toLinearChannels(hex);
	const luma = luminance(channels);
	return toHex(channels.map((value) => luma + keep * (value - luma)));
}

/**
 * Scales a colour down to `target` luminance. The ratios between its channels are
 * untouched, so it reads as the same colour in shade rather than another colour —
 * and going down only ever widens the gap to light text.
 */
function dimTo(hex: string, target: number): string {
	const channels = toLinearChannels(hex);
	const factor = target / luminance(channels);
	return toHex(channels.map((value) => value * factor));
}

/**
 * The badge of a ride that will not come: its line's hue, drained and dimmed to a
 * plate. A plate dimmed that way carries light text, so the text follows the plate;
 * every entry of the palette is asserted to stay above AA in either case.
 */
export function mutedLineStyle(style: LineStyle): LineStyle {
	const background = drainChroma(style.background, MUTED_CHROMA);
	if (luminance(toLinearChannels(background)) <= MUTED_MAX_LUMINANCE) {
		return { background, text: style.text };
	}
	return { background: dimTo(background, MUTED_MAX_LUMINANCE), text: '#fff' };
}

export const LINE_STYLES: Record<string, LineStyle> = {
	S1: { background: '#008256', text: '#fff' },
	S11: { background: '#008256', text: '#fff' },
	S12: { background: '#008256', text: '#fff' },

	S2: { background: '#aa70b8', text: SLATE_DARK },

	S3: { background: '#ffdc01', text: SLATE_DARK },

	S31: { background: '#007870', text: '#fff' },
	S32: { background: '#007870', text: '#fff' },
	S33: { background: '#824391', text: '#fff' },

	S4: { background: '#9f184c', text: '#fff' },

	S41: { background: '#bed730', text: SLATE_DARK },
	S42: { background: '#00728d', text: '#fff' },

	S5: { background: '#f59795', text: SLATE_DARK },
	S51: { background: '#f59795', text: SLATE_DARK },
	S52: { background: '#f59795', text: SLATE_DARK },

	S6: { background: '#01bdf2', text: SLATE_DARK },

	S7: { background: '#fff101', text: SLATE_DARK },
	S71: { background: '#fff101', text: SLATE_DARK },

	S8: { background: '#6e6928', text: '#fff' },
	S81: { background: '#6e6928', text: '#fff' },

	S9: { background: '#7fc241', text: SLATE_DARK },

	'1': { background: '#d61a20', text: '#fff' },
	'2': { background: '#0072bc', text: '#fff' },
	// Was #937138: 4.51:1 against its white text, the tightest entry in the palette
	// by a wide margin, so tight that rounding a derived shade to 8 bits could push
	// it under AA (the muted badge of this line did). Darkened within the same hue.
	'3': { background: '#8f6d34', text: '#fff' },
	'4': { background: '#fec210', text: SLATE_DARK },
	'5': { background: '#15c0f2', text: SLATE_DARK },
	'6': { background: '#80c342', text: SLATE_DARK },
	'7': { background: '#58595b', text: '#fff' },
	'8': { background: '#f7931d', text: SLATE_DARK },
	'10': { background: '#a4d7bb', text: SLATE_DARK },

	// Official KVV GTFS colors (projekte.kvv-efa.de), darkened where needed to
	// reach WCAG AA (4.5:1) — the same treatment as the entries above. 17 and
	// 18 pass unmodified; 19 keeps its official gray with dark text (white text
	// on the official gray fails AA); E reuses the S1 darkening of the same
	// official green; NL1/NL2 reuse the darkened colors of trams 1/2, which
	// share their official colors.
	'17': { background: '#691103', text: '#fff' },
	'18': { background: '#156e41', text: '#fff' },
	'19': { background: '#b3b3b3', text: SLATE_DARK },
	E: { background: '#008256', text: '#fff' },
	NL1: { background: '#d61a20', text: '#fff' },
	NL2: { background: '#0072bc', text: '#fff' }
};

// A line's plate is decided by its name and its vehicle type alone — the sidebar
// needs badges for lines it has no departure for.
export function getLineStyle(line: Pick<Departure, 'lineName' | 'vehicleType'>): LineStyle {
	const lineName = line.lineName;

	if (isReplacementBus(lineName)) {
		return BUS_STYLE;
	}

	if (/^(ICE|IC|EC|ECE)/i.test(lineName)) {
		return { background: '#d61a20', text: '#fff' };
	}

	if (/^(NJ|EN)/i.test(lineName)) {
		return { background: '#001f52', text: '#fff' };
	}

	if (lineName.startsWith('TGV')) {
		return { background: '#224980', text: '#fff' };
	}

	if (/^(RE|RB|IRE|MEX)/i.test(lineName)) {
		return { background: '#ffd600', text: SLATE_DARK };
	}

	if (isBusVehicleType(line.vehicleType)) {
		return BUS_STYLE;
	}

	// Own-property lookup only: a plain `LINE_STYLES[name] ?? fallback` would
	// hit the prototype chain for hostile names like `__proto__` (truthy, so
	// the fallback never fires) and render `background-color: undefined`.
	return Object.hasOwn(LINE_STYLES, lineName) ? LINE_STYLES[lineName] : UNKNOWN_LINE_STYLE;
}
