import module from 'module';
import $ from '../../../jquery';
import { runBotAction, showActionError } from './action';

module.on('componentpage', () => {
	$('#main')
		.action('bot_card_action', async function (e) {
			e.preventDefault();
			const button = this;
			const actions = button.closest('.js-bot_card_actions');
			actions.querySelectorAll('button').forEach((item) => {
				item.disabled = true;
			});
			const error = await runBotAction('chat.aiBots.cardAction', {
				Msg_id: button.dataset.msgId,
				action_id: button.dataset.actionId,
			});
			button.remove();
			const rest = actions.querySelectorAll('button');
			rest.forEach((item) => {
				item.disabled = false;
			});
			if (!rest.length)
				actions.remove();
			if (error)
				showActionError(error);
		})
		.action('bot_card_say', function (e) {
			e.preventDefault();
			document.getElementById('text').value = this.dataset.text;
			document.getElementById('mainSubmitForm').click();
		});
});
