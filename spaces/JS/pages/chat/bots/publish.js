import module from 'module';
import $ from '../../../jquery';
import { runBotAction, showActionError } from './action';

module.on('componentpage', () => {
	$('#main').action('ai_bot_publish', async function (e) {
		e.preventDefault();
		const button = this;
		button.disabled = true;
		const error = await runBotAction('chat.aiBots.publish', {
			Msg_id: button.dataset.msgId,
		});
		button.closest('.js-bot_action').remove();
		if (error)
			showActionError(error);
	});
});
