import module from 'module';
import { buildBotCortex, buildPixelMaskPath, getPlaceholderSeed, SHIELD_ROWS, ZONES, ZONE_COLORS } from './botCortex';

const SHIELD_OUTER_PATH = buildPixelMaskPath((row, col) => SHIELD_ROWS[row][col] === 'S');
const SHIELD_INNER_PATH = buildPixelMaskPath((row, col) => SHIELD_ROWS[row][col] === 'G');

function mixColors(color, background, weight) {
	const parse = (hex) => {
		const n = parseInt(hex.slice(1), 16);
		return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
	};
	const a = parse(color);
	const b = parse(background);
	return `rgb(${a.map((value, i) => Math.round(value * weight + b[i] * (1 - weight))).join(',')})`;
}

function getLayerColor(zone, intensity) {
	const color = ZONE_COLORS[zone];
	if (intensity === 1)
		return mixColors(color, '#1d2038', 0.52);
	if (intensity === 2)
		return mixColors(color, '#181a2c', 0.82);
	return color;
}

function renderPath(layer, isAnimated, isWaking) {
	const zoneIndex = ZONES.indexOf(layer.zone);
	if (isWaking) {
		return `<path class="bot-cortex-grid__path bot-cortex-grid__path--waking" fill="${ZONE_COLORS[layer.zone]}" ` +
			`style="animation-delay: ${(zoneIndex * 0.16).toFixed(2)}s" d="${layer.d}" />`;
	}
	const delay = ((zoneIndex * 0.35 + layer.intensity * 0.2) % 2).toFixed(2);
	const activeClass = isAnimated && layer.active ? ' bot-cortex-grid__path--active' : '';
	return `<path class="bot-cortex-grid__path${activeClass}" fill="${getLayerColor(layer.zone, layer.intensity)}" ` +
		`style="animation-delay: ${delay}s" d="${layer.d}" />`;
}

export function renderCortexGrid(el, cortex, { isEnabled, isGuarded, isWaking }) {
	el.classList.toggle('bot-cortex-grid--disabled', !isEnabled);
	el.classList.toggle('bot-cortex-grid--guarded', isGuarded);
	const shield = isGuarded ? `
		<g class="bot-cortex-grid__shield">
			<path class="bot-cortex-grid__shield-outer" d="${SHIELD_OUTER_PATH}" />
			<path class="bot-cortex-grid__shield-inner" d="${SHIELD_INNER_PATH}" />
		</g>
	` : '';
	el.innerHTML = `
		<svg class="bot-cortex-grid__svg" viewBox="0 0 32 32" shape-rendering="crispEdges" aria-hidden="true">
			${cortex.zoneIntensityPaths.map((layer) => renderPath(layer, isEnabled, isWaking)).join('')}
			<path class="bot-cortex-grid__glint" d="M12 13h2v3h-2zM18 13h2v3h-2zM15 18h2v1h-2z" />
			${shield}
		</svg>
	`;
}

export function initCortexGrid(el) {
	const data = JSON.parse(el.dataset.cortex);
	const cortex = buildBotCortex(data.cortexSeed ?? getPlaceholderSeed(data.botId), data.chatMood);
	renderCortexGrid(el, cortex, {
		isEnabled: data.enabled,
		isGuarded: data.enabled && !!data.spirit?.guarded,
		isWaking: false,
	});
}

module.on('componentpage', () => {
	for (const el of document.querySelectorAll('.js-bot_cortex_grid'))
		initCortexGrid(el);
});
