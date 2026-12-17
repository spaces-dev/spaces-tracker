import module from 'module';
import * as pushstream from '../../../core/lp';

export function updateEnergy(roomId, userId, energy) {
	const botSelector = `[data-room-id="${roomId}"][data-user-id="${userId}"]`;
	for (const badge of document.querySelectorAll(`.js-bot_energy${botSelector}`)) {
		badge.querySelector('.js-bot_energy_text').textContent = energy.text;
		badge.classList.toggle('bot-energy--low', energy.is_low == 1);
		badge.classList.remove('hide');
	}
	for (const link of document.querySelectorAll(`.js-bot_energy_link${botSelector}`)) {
		link.classList.toggle('hide', link.dataset.isEmpty != energy.is_empty);
		const counter = link.querySelector('.js-cnt');
		if (counter)
			counter.textContent = energy.counter;
	}
}

module.on('componentpage', () => {
	pushstream.on('message', 'ai_bot_energy', (message) => {
		if (message.act == pushstream.TYPES.AI_BOT_ENERGY_CHANGED)
			updateEnergy(message.room_id, message.user_id, message.energy);
	});
	return () => pushstream.off('message', 'ai_bot_energy');
});
