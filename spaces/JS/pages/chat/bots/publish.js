import module from 'module';
import $ from '../../../jquery';
import { runBotAction, showActionError } from './action';

module.on('componentpage', () => {
	$('#main').action('ai_bot_publish', async function (e) {
		e.preventDefault();
		const button = this;
		const actions = button.closest('.js-bot_action');
		actions.querySelectorAll('button').forEach((item) => {
			item.disabled = true;
		});
		const error = await runBotAction('chat.aiBots.publish', {
			Msg_id: button.dataset.msgId,
			action_id: button.dataset.actionId,
		});
		actions.remove();
		if (error)
			showActionError(error);
	});
});
