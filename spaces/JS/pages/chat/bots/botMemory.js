import module from 'module';
import $ from '../../../jquery';
import { saveToggle } from './action';

module.on('componentpage', () => {
	$('#main')
		.on('switchToggle', '[data-action="ai_bot_memory_setting"]', function (e) {
			saveToggle(e, 'chat.aiBots.setMemorySettings', {
				Rid: this.dataset.roomId,
				Bot_id: this.dataset.botId,
				setting: this.dataset.setting,
			});
		})
		.on('switchToggle', '[data-action="ai_bot_memory_entry"]', function (e) {
			saveToggle(e, 'chat.aiBots.setMemoryEnabled', {
				Rid: this.dataset.roomId,
				Bot_id: this.dataset.botId,
				memory_id: this.dataset.memoryId,
			});
		});
});
