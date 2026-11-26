import module from 'module';
import $ from '../../../jquery';
import { saveToggle } from './action';

module.on('componentpage', () => {
	$('#main')
		.on('switchToggle', '[data-action="ai_bot_command"]', function (e) {
			saveToggle(e, 'chat.aiBots.setCommandEnabled', {
				Bot_id: this.dataset.botId,
				Command_id: this.dataset.commandId,
			});
		})
		.on('switchToggle', '[data-action="ai_bot_web_search"]', function (e) {
			saveToggle(e, 'chat.aiBots.setWebSearchEnabled', {
				Bot_id: this.dataset.botId,
			});
		});
});
