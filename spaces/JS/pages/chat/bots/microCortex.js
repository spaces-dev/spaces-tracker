import module from 'module';
import Spaces from '../../../spacesLib';
import { L } from '../../../core/l10n';
import { resolveActiveZones, ZONE_COLORS } from './botCortex';

function getZoneName(zone) {
	// l10n-set context="ai-bot-zone-accusative"
	const names = {
		warmth: L('теплоту'),
		wit: L('остроумие'),
		curiosity: L('любопытство'),
		boundaries: L('твёрдость'),
		energy: L('задор'),
		memory: L('впечатлительность'),
	};
	// l10n-reset
	return names[zone];
}

function getMoodName(mood) {
	// l10n-set context="ai-bot-mood"
	const names = {
		neutral: L('Спокоен'),
		happy: L('Радуется'),
		angry: L('Раздражён'),
		sad: L('Грустит'),
		bored: L('Скучает'),
		flirty: L('Флиртует'),
		tipsy: L('Навеселе'),
	};
	// l10n-reset
	return names[mood];
}

function renderMicroCortex(el, mood) {
	if (!mood.enabled) {
		el.remove();
		return;
	}
	const zone = resolveActiveZones(mood.cortexSeed, mood.chatMood)[0];
	const zoneName = getZoneName(zone);
	el.title = mood.chatMood ?
		L('{moodName}, проявляет {zoneName}', { zoneName, moodName: getMoodName(mood.chatMood.mood) }) :
		L('Проявляет {zoneName}', { zoneName });
	el.setAttribute('aria-label', el.title);
	el.style.borderColor = `${ZONE_COLORS[zone]}73`;
	el.style.setProperty('--cortex-color', ZONE_COLORS[zone]);
	el.classList.remove('bot-micro-cortex--pending');
}

module.on('componentpage', () => {
	const moods = new Map();

	const getMood = (el) => {
		const { roomId, botUserId } = el.dataset;
		if (el.dataset.mood)
			return Promise.resolve({ code: 0, mood: JSON.parse(el.dataset.mood) });

		const key = `${roomId}:${botUserId}`;
		if (!moods.has(key)) {
			const request = Spaces.asyncApi('chat.aiBots.mood', {
				Rid: roomId,
				Bot_user_id: botUserId,
			});
			request.then((response) => {
				if (response.code != 0)
					moods.delete(key);
			});
			moods.set(key, request);
		}
		return moods.get(key);
	};

	module.on('component', () => {
		for (const el of document.querySelectorAll('.js-bot_micro_cortex:not([data-inited])')) {
			el.dataset.inited = 'true';
			getMood(el).then((response) => {
				if (response.code != 0) {
					el.remove();
					return;
				}
				renderMicroCortex(el, response.mood);
			});
		}
	});

	return () => module.on('component', undefined);
});
