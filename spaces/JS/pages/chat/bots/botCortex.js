// Порт frontend/src/utils/bot/botCortex.ts и shared/src/botCortexShapes.ts из LikeSpace.
export const GRID_SIZE = 32;

export const ZONES = ['warmth', 'wit', 'curiosity', 'boundaries', 'energy', 'memory'];

export const ZONE_COLORS = {
	warmth: '#f472b6',
	wit: '#fbbf24',
	curiosity: '#38bdf8',
	boundaries: '#f87171',
	energy: '#34d399',
	memory: '#a78bfa',
};

export const SHIELD_ROWS = [
	'................................',
	'....SSSSSSSSSSSSSSSSSSSSSSSS....',
	'..SSSGGGGGGGGGGGGGGGGGGGGGGSSS..',
	'.SSGG......................GGSS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SG..........................GS.',
	'.SSG........................GSS.',
	'..SG........................GS..',
	'..SSG......................GSS..',
	'...SG......................GS...',
	'...SSG....................GSS...',
	'....SSG..................GSS....',
	'.....SSG................GSS.....',
	'......SSG..............GSS......',
	'.......SSG............GSS.......',
	'........SSGG........GGSS........',
	'..........SSGG....GGSS..........',
	'............SSGGGGSS............',
	'..............SSSS..............',
	'................................',
];

const SOUL_FORMS = ['star', 'cloud', 'triangle', 'crescent', 'orb', 'bean', 'heart', 'hat'];

const ZONE_ANCHORS = {
	warmth: { cx: -0.38, cy: -0.32 },
	wit: { cx: 0.4, cy: -0.3 },
	curiosity: { cx: 0.0, cy: -0.52 },
	energy: { cx: 0.0, cy: 0.04 },
	memory: { cx: -0.34, cy: 0.42 },
	boundaries: { cx: 0.36, cy: 0.4 },
};

function hashString(input) {
	let hash = 0x811c9dc5;
	for (let i = 0; i < input.length; i += 1) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

function cellNoise(seed, row, col) {
	let x = (seed ^ Math.imul(row + 1, 0x9e3779b1) ^ Math.imul(col + 1, 0x85ebca6b)) >>> 0;
	x ^= x >>> 16;
	x = Math.imul(x, 0x7feb352d) >>> 0;
	x ^= x >>> 15;
	x = Math.imul(x, 0x846ca68b) >>> 0;
	x ^= x >>> 16;
	return (x >>> 0) / 0xffffffff;
}

function clamp01(value) {
	return Math.max(0, Math.min(1, value));
}

function isFullProfile(seed) {
	return 'version' in seed;
}

function getPreferences(seed) {
	if (!isFullProfile(seed)) {
		return {
			enjoysPhilosophy: seed.enjoysPhilosophy,
			boredomSensitivity: seed.boredomSensitivity,
			turnOnsCount: 2,
			turnOffsCount: 2,
			signatureCount: 2,
		};
	}
	const prefs = seed.conversationPrefs;
	return {
		enjoysPhilosophy: !!prefs && prefs.enjoysPhilosophy === true,
		boredomSensitivity: prefs ? prefs.boredomSensitivity : 50,
		turnOnsCount: prefs ? prefs.turnOns.length : 0,
		turnOffsCount: prefs ? prefs.turnOffs.length : 0,
		signatureCount: seed.speechAndQuirks ? seed.speechAndQuirks.signatureWords.length : 0,
	};
}

function getHashInput(seed) {
	const { temperament, accentuation } = seed;
	// Хэш зависит от порядка ключей и типов, а Perl не сохраняет порядок и отдаёт дробные числа строками.
	const t = {
		sanguine: temperament.sanguine,
		choleric: temperament.choleric,
		melancholic: temperament.melancholic,
		phlegmatic: temperament.phlegmatic,
	};
	if (!isFullProfile(seed)) {
		return {
			t,
			a: {
				primary: accentuation.primary,
				...(accentuation.secondary ? { secondary: accentuation.secondary } : {}),
				intensity: Number(accentuation.intensity),
			},
			o: seed.openness,
			p: seed.enjoysPhilosophy,
			b: seed.boredomSensitivity,
			s: seed.traitSeed,
		};
	}
	const prefs = seed.conversationPrefs;
	const speech = seed.speechAndQuirks;
	return {
		t,
		a: {
			primary: accentuation.primary,
			intensity: Number(accentuation.intensity),
			...(accentuation.secondary !== undefined ? { secondary: accentuation.secondary } : {}),
		},
		o: seed.openness,
		p: prefs ? prefs.enjoysPhilosophy : false,
		b: prefs ? prefs.boredomSensitivity : 50,
		on: prefs ? prefs.turnOns : [],
		off: prefs ? prefs.turnOffs : [],
		w: speech ? speech.signatureWords : [],
		q: speech ? speech.quirkOrFlaw : '',
		l: speech ? speech.lifePhilosophy : '',
	};
}

function computeZoneStrengths(seed) {
	const { sanguine, choleric, melancholic, phlegmatic } = seed.temperament;
	const { primary, secondary, intensity } = seed.accentuation;
	const openness = seed.openness / 100;
	const expr = Math.max(1, seed.expressiveness) / 3;
	const { enjoysPhilosophy, boredomSensitivity, turnOnsCount, turnOffsCount, signatureCount } = getPreferences(seed);
	const hasAccent = (...types) => {
		if (types.includes(primary))
			return true;
		return !!secondary && types.includes(secondary);
	};

	return {
		warmth: clamp01(
			0.22 +
			(sanguine / 100) * 0.34 +
			openness * 0.3 +
			(phlegmatic / 100) * 0.1 +
			(hasAccent('emotive', 'hyperthymic', 'exalted') ? 0.16 * intensity : 0)
		),
		wit: clamp01(
			0.18 +
			(sanguine / 100) * 0.3 +
			(choleric / 100) * 0.18 +
			expr * 0.22 +
			Math.min(0.14, signatureCount * 0.035) +
			(hasAccent('demonstrative', 'hyperthymic', 'labile') ? 0.16 * intensity : 0)
		),
		curiosity: clamp01(
			0.2 +
			(melancholic / 100) * 0.25 +
			(enjoysPhilosophy ? 0.24 : 0.04) +
			Math.min(0.18, turnOnsCount * 0.045) +
			openness * 0.12 +
			(hasAccent('pedantic', 'schizoid', 'cyclothymic') ? 0.14 * intensity : 0)
		),
		boundaries: clamp01(
			0.34 +
			(choleric / 100) * 0.28 +
			(1 - openness) * 0.2 +
			(boredomSensitivity / 100) * 0.14 +
			Math.min(0.14, turnOffsCount * 0.035) +
			(hasAccent('excitable', 'stuck', 'schizoid') ? 0.16 * intensity : 0)
		),
		energy: clamp01(
			0.18 +
			(sanguine / 100) * 0.32 +
			(choleric / 100) * 0.34 +
			expr * 0.22 +
			(hasAccent('hyperthymic', 'exalted', 'excitable') ? 0.14 * intensity : 0) -
			(phlegmatic / 100) * 0.12
		),
		memory: clamp01(
			0.22 +
			(melancholic / 100) * 0.36 +
			(phlegmatic / 100) * 0.24 +
			(hasAccent('stuck', 'dysthymic', 'anxious', 'emotive') ? 0.18 * intensity : 0)
		),
	};
}

function resolveSoulForm(seed, hash) {
	const { sanguine, choleric, melancholic, phlegmatic } = seed.temperament;
	const accent = seed.accentuation.primary;
	const openness = seed.openness;
	const { enjoysPhilosophy } = getPreferences(seed);
	const scores = {
		star: sanguine * 0.42 + choleric * 0.36 + (accent === 'hyperthymic' || accent === 'demonstrative' ? 28 : 0),
		cloud: phlegmatic * 0.48 + openness * 0.35 + (accent === 'emotive' || accent === 'labile' ? 24 : 0),
		triangle: choleric * 0.52 + (100 - openness) * 0.24 + (accent === 'excitable' || accent === 'pedantic' ? 26 : 0),
		crescent: melancholic * 0.52 + (enjoysPhilosophy ? 22 : 0) +
			(accent === 'schizoid' || accent === 'dysthymic' ? 26 : 0),
		orb: phlegmatic * 0.45 + sanguine * 0.25 + (accent === 'stuck' || accent === 'anxious' ? 24 : 0),
		bean: sanguine * 0.45 + phlegmatic * 0.3 + (accent === 'cyclothymic' || accent === 'labile' ? 24 : 0),
		heart: openness * 0.5 + sanguine * 0.35 + (accent === 'exalted' || accent === 'emotive' ? 28 : 0),
		hat: (enjoysPhilosophy ? 30 : 0) + melancholic * 0.34 + sanguine * 0.24 +
			(accent === 'demonstrative' || accent === 'pedantic' ? 26 : 0),
	};
	let best = 'star';
	let bestScore = -1;
	SOUL_FORMS.forEach((form, i) => {
		const jitter = (((hash >>> ((i * 3) % 24)) & 0x7) / 7) * 7;
		const total = scores[form] + jitter;
		if (total > bestScore) {
			bestScore = total;
			best = form;
		}
	});
	return best;
}

export function soulFormSdf(form, rx, ry, t) {
	const breathe = 0.022 * Math.sin(t * 1.9 + rx * 2.1 - ry * 1.7);
	if (form === 'star') {
		const ang = Math.atan2(ry, rx) + Math.PI * 0.5;
		return Math.hypot(rx, ry) - (0.84 + 0.34 * Math.cos(ang * 5)) + breathe;
	}
	if (form === 'cloud') {
		const topCenter = Math.hypot(rx, ry + 0.34) - 0.5;
		const topLeft = Math.hypot(rx + 0.56, ry + 0.06) - 0.42;
		const topRight = Math.hypot(rx - 0.56, ry + 0.06) - 0.42;
		const sideLeft = Math.hypot(rx + 0.78, ry - 0.28) - 0.34;
		const sideRight = Math.hypot(rx - 0.78, ry - 0.28) - 0.34;
		const baseBar = Math.max(Math.abs(rx) - 0.72, Math.abs(ry - 0.32) - 0.24) - 0.06;
		return Math.min(topCenter, topLeft, topRight, sideLeft, sideRight, baseBar) + breathe;
	}
	if (form === 'triangle') {
		const x = Math.abs(rx);
		const y = ry + 0.14;
		const topHalfW = Math.max(0, (y + 0.96) * 0.54);
		return Math.max(x - topHalfW, y - 0.7, -y - 0.96) - 0.08 + breathe;
	}
	if (form === 'crescent') {
		const outer = Math.hypot(rx + 0.06, ry) - 1.06;
		const cutout = -(Math.hypot(rx - 0.66, ry + 0.2) - 0.72);
		const faceSeat = Math.hypot(rx, ry - 0.04) - 0.6;
		return Math.min(Math.max(outer, cutout), faceSeat) + breathe;
	}
	if (form === 'bean') {
		const topLobe = Math.hypot(rx - 0.16, ry + 0.42) - 0.6;
		const botLobe = Math.hypot(rx - 0.16, ry - 0.44) - 0.62;
		const spine = Math.hypot((rx - 0.28) * 1.15, ry * 0.72) - 0.6;
		const waistCarve = -(Math.hypot(rx + 0.72, ry) - 0.48);
		return Math.max(Math.min(topLobe, botLobe, spine), waistCarve) + breathe;
	}
	if (form === 'heart') {
		const ax = Math.abs(rx);
		const y = ry + 0.06;
		const lobe = Math.hypot(ax - 0.44, y + 0.34) - 0.56;
		const lowerW = Math.max(0, (0.96 - y) * 0.76);
		const lower = Math.max(ax - lowerW, y - 0.96, -y - 0.32) - 0.06;
		return Math.min(lobe, lower) + breathe;
	}
	if (form === 'hat') {
		const brim = Math.hypot(rx * 0.86, (ry - 0.46) * 2.5) - 0.94;
		const crownY = ry + 0.16;
		const tipShift = Math.max(0, -crownY) * 0.28;
		const crownHalfW = Math.max(0, (crownY + 0.96) * 0.56);
		const crown = Math.max(Math.abs(rx - tipShift) - crownHalfW, crownY - 0.6, -crownY - 0.96) - 0.08;
		return Math.min(brim, crown) + breathe;
	}
	return Math.hypot(rx, ry) - 0.98 + breathe;
}

export function zoneAtSoulPoint(nx, ny, simT, weights, activeZones) {
	let best = 'warmth';
	let bestScore = -1e9;
	ZONES.forEach((id, i) => {
		const anchor = ZONE_ANCHORS[id];
		const ox = anchor.cx + Math.sin(simT * 0.9 + i * 1.3) * 0.1;
		const oy = anchor.cy + Math.cos(simT * 0.8 + i * 1.7) * 0.1;
		const traitBias = (weights[id] - 0.5) * 0.62;
		const liveSwell = activeZones.includes(id) ? 0.055 : 0;
		const warp = 0.068 * Math.sin(nx * 4.2 + ny * 3.1 + simT * 1.1 + i);
		const score = -Math.hypot(nx - ox, ny - oy) + traitBias + liveSwell + warp;
		if (score > bestScore) {
			bestScore = score;
			best = id;
		}
	});
	return best;
}

export function buildPixelMaskPath(isFilled) {
	let d = '';
	for (let row = 0; row < GRID_SIZE; row += 1) {
		let col = 0;
		while (col < GRID_SIZE) {
			if (!isFilled(row, col)) {
				col += 1;
				continue;
			}
			const start = col;
			while (col < GRID_SIZE && isFilled(row, col))
				col += 1;
			d += `M${start} ${row}h${col - start}v1h-${col - start}z`;
		}
	}
	return d;
}

function getPixelIntensity(noise, isDormant, isActive) {
	if (isDormant)
		return noise < 0.45 ? 2 : 1;
	if (isActive)
		return noise < 0.65 ? 3 : 2;
	return noise < 0.4 ? 2 : 1;
}

function buildZoneIntensityPaths(soulForm, zoneWeights, activeZones, hash, isDormant) {
	const grid = [];
	for (let row = 0; row < GRID_SIZE; row += 1) {
		const line = [];
		for (let col = 0; col < GRID_SIZE; col += 1) {
			const rx = (col - 15.5) / 9.2;
			const ry = (row - 15.0) / 8.5;
			const zone = soulFormSdf(soulForm, rx, ry, 0) <= 0 ? zoneAtSoulPoint(rx, ry, 0, zoneWeights, activeZones) : null;
			const intensity = zone ? getPixelIntensity(cellNoise(hash, row, col), isDormant, activeZones.includes(zone)) : 0;
			line.push({ zone, intensity });
		}
		grid.push(line);
	}

	const paths = [];
	for (const zone of ZONES) {
		for (const intensity of [1, 2, 3]) {
			const d = buildPixelMaskPath((row, col) => grid[row][col].zone === zone && grid[row][col].intensity === intensity);
			if (d)
				paths.push({ zone, intensity, active: activeZones.includes(zone), d });
		}
	}
	return paths;
}

export function getPlaceholderSeed(botId) {
	const n = hashString(`bot-placeholder:${botId}`);
	const sanguine = 20 + (n % 25);
	const choleric = 15 + ((n >>> 5) % 25);
	const melancholic = 15 + ((n >>> 10) % 25);
	return {
		expressiveness: 1,
		temperament: {
			sanguine,
			choleric,
			melancholic,
			phlegmatic: Math.max(0, 100 - sanguine - choleric - melancholic),
		},
		accentuation: {
			primary: 'labile',
			intensity: 0.5,
		},
		openness: 50,
		enjoysPhilosophy: false,
		boredomSensitivity: 50,
		traitSeed: `placeholder-${botId}`,
	};
}

export function resolveActiveZones(seed, chatMood) {
	if (chatMood && chatMood.activeZones.length)
		return [...chatMood.activeZones];

	const zoneWeights = computeZoneStrengths(seed);
	return [...ZONES].sort((a, b) => zoneWeights[b] - zoneWeights[a]).slice(0, 2);
}

export function buildBotCortex(seed, chatMood) {
	const hash = hashString(JSON.stringify(getHashInput(seed)));
	const soulForm = resolveSoulForm(seed, hash);
	const zoneWeights = computeZoneStrengths(seed);
	const activeZones = resolveActiveZones(seed, chatMood);
	const dominantZone = [...ZONES].sort((a, b) => zoneWeights[b] - zoneWeights[a])[0];
	const zoneIntensityPaths = buildZoneIntensityPaths(soulForm, zoneWeights, activeZones, hash, seed.expressiveness === 0);
	return { soulForm, zoneWeights, activeZones, dominantZone, zoneIntensityPaths };
}
