import module from 'module';
import page_loader from '../../../ajaxify';
import $ from '../../../jquery';
import { runLinkAction } from './action';

module.on('componentpage', () => {
	$('#main').action('ai_bot_virtual_marriage', function (e) {
		e.preventDefault();
		runLinkAction(this, 'chat.aiBots.setVirtualMarriage', {
			Rid: this.dataset.roomId,
			Bot_id: this.dataset.botId,
			Confirmed: this.dataset.confirmed,
		}, () => page_loader.reload());
	});
});
