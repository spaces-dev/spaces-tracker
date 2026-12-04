import module from 'module';
import $ from '../../../jquery';
import Spaces from '../../../spacesLib';
import { initCortexGrid } from './cortexGrid';

async function loadMood(header) {
	if (header.dataset.requested)
		return;
	header.dataset.requested = 'true';
	const mood = header.querySelector('.js-bot_header_mood');
	const response = await Spaces.asyncApi('chat.aiBots.moodButton', {
		Rid: header.dataset.roomId,
		Bot_user_id: header.dataset.botUserId,
	});
	if (response.code != 0) {
		mood.remove();
		return;
	}
	mood.innerHTML = response.widget;
	initCortexGrid(mood.querySelector('.js-bot_cortex_grid'));
	if (response.emoji) {
		const emoji = header.querySelector('.js-bot_header_emoji');
		emoji.textContent = response.emoji;
		emoji.classList.remove('hide');
	}
}

module.on('componentpage', () => {
	for (const header of document.querySelectorAll('.js-bot_header:not([data-lazy])'))
		loadMood(header);
	$('#main').on('popper:beforeOpen', '.js-chat_message_menu', function () {
		const header = this.querySelector('.js-bot_header');
		if (header)
			loadMood(header);
	});
});
