import module from 'module';
import page_loader from '../../../ajaxify';
import $ from '../../../jquery';
import { L } from '../../../core/l10n';
import { runBotAction, runToggleAction, showActionError } from './action';
import { buildBotCortex, getPlaceholderSeed } from './botCortex';
import { renderCortexGrid } from './cortexGrid';
import { createCortexSoul, vibrate } from './cortexSoul';

const DEFAULT_SPIRIT = {
	emotion: 'curious',
	weather: 'starlight',
	guarded: false,
	shieldStrength: 'none',
	canCelebrate: false,
};

function getInteractionHint(state) {
	const hints = {
		rejected: L('Щит поднят: сейчас не хочет, чтобы его трогали'),
		petting: L('Мурлычет: нравится, когда гладят'),
		playing: L('Радостно играет'),
		bored: L('Устал играть: немного отдыхает'),
		dizzy: L('Кружится голова от тряски'),
	};
	return hints[state];
}

function initSoul(el) {
	const data = JSON.parse(el.dataset.cortex);
	const cortex = buildBotCortex(data.cortexSeed ?? getPlaceholderSeed(data.botId), data.chatMood);
	const spirit = data.spirit ?? DEFAULT_SPIRIT;
	el.classList.toggle('bot-cortex--guarded', data.enabled && spirit.guarded);
	if (!data.enabled) {
		el.classList.add('bot-cortex--disabled');
		const soul = createCortexSoul(el, cortex, spirit, {
			isDisabled: true,
			onSelectZone: () => {},
			onInteractionState: () => {},
		});
		return () => soul.destroy();
	}

	const hint = document.getElementById('ai_bot_cortex_hint');
	const defaultHint = hint.textContent;
	const celebrateButton = document.getElementById('ai_bot_cortex_celebrate');
	const zoneChips = [...document.querySelectorAll('.js-bot_cortex_zone')];
	const inspectors = [...document.querySelectorAll('.js-bot_cortex_inspector')];
	const reactionKind = document.getElementById('ai_bot_cortex_zones').dataset.reaction;
	let selectedZone = null;
	let reactionTimer;
	let soul;

	const setReacting = (isReacting) => {
		const isDarkening = isReacting && reactionKind === 'darken';
		el.classList.toggle(`bot-cortex--react-${reactionKind}`, isReacting);
		el.classList.toggle('bot-cortex--guarded', spirit.guarded || isDarkening);
	};

	const react = () => {
		vibrate(reactionKind === 'darken' ? 'medium' : 'light');
		clearTimeout(reactionTimer);
		setReacting(true);
		reactionTimer = setTimeout(() => setReacting(false), 1150);
	};

	const selectZone = (zone) => {
		selectedZone = zone;
		soul.setSelectedZone(zone);
		if (zone)
			react();
		zoneChips.forEach((chip) => {
			chip.classList.toggle('bot-cortex-card__zone--selected', chip.dataset.zone === zone);
		});
		inspectors.forEach((inspector) => {
			inspector.classList.toggle('bot-cortex-card__detail--hidden', inspector.dataset.zone !== zone);
		});
		hint.classList.toggle('bot-cortex-card__detail--hidden', !!zone);
	};
	soul = createCortexSoul(el, cortex, spirit, {
		isDisabled: false,
		onSelectZone: selectZone,
		onInteractionState: (state) => {
			hint.textContent = getInteractionHint(state) ?? defaultHint;
		},
	});
	zoneChips.forEach((chip) => {
		chip.addEventListener('click', () => {
			const nextZone = selectedZone === chip.dataset.zone ? null : chip.dataset.zone;
			selectZone(nextZone);
		});
	});
	if (celebrateButton) {
		celebrateButton.addEventListener('click', () => {
			vibrate('light');
			soul.celebrate();
		});
	}
	return () => {
		clearTimeout(reactionTimer);
		soul.destroy();
	};
}

async function awaken(button) {
	const awakenBlock = document.getElementById('ai_bot_cortex_awaken');
	const generatingBlock = document.getElementById('ai_bot_cortex_generating');
	const wakingCortex = buildBotCortex(getPlaceholderSeed(button.dataset.botId));
	awakenBlock.classList.add('hide');
	renderCortexGrid(document.getElementById('ai_bot_cortex_waking'), wakingCortex, {
		isEnabled: true,
		isGuarded: false,
		isWaking: true,
	});
	generatingBlock.classList.remove('hide');
	const error = await runBotAction('chat.aiBots.setCharacterEnabled', {
		Bot_id: button.dataset.botId,
		Enabled: 1,
	});
	if (!button.isConnected)
		return;
	if (error) {
		generatingBlock.classList.add('hide');
		awakenBlock.classList.remove('hide');
		showActionError(error);
		return;
	}
	page_loader.reload();
}

module.on('componentpage', () => {
	$('#main').on('switchToggle', '[data-action="ai_bot_character"]', async function (e) {
		const error = await runToggleAction(e, 'chat.aiBots.setCharacterEnabled', {
			Bot_id: this.dataset.botId,
		});
		if (!error && this.isConnected)
			page_loader.reload();
	});
	const awakenButton = document.getElementById('ai_bot_cortex_awaken_button');
	if (awakenButton)
		awakenButton.addEventListener('click', () => awaken(awakenButton));
	const soulEl = document.querySelector('.js-bot_cortex_soul');
	if (soulEl)
		return initSoul(soulEl);
});
