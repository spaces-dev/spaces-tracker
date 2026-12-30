import module from 'module';
import page_loader from '../../../ajaxify';
import $ from '../../../jquery';
import Spaces from '../../../spacesLib';
import { runLinkAction, runToggleAction } from './action';

module.on('componentpage', () => {
	$('#main')
		.action('ai_bot_install', function (e) {
			e.preventDefault();
			runLinkAction(this, 'chat.aiBots.install', {
				Rid: this.dataset.roomId,
				Bot_id: this.dataset.botId,
			}, () => Spaces.redirect(this.dataset.viewUrl));
		})
		.action('ai_bot_remove', function (e) {
			e.preventDefault();
			runLinkAction(this, 'chat.aiBots.remove', {
				Rid: this.dataset.roomId,
				Bot_id: this.dataset.botId,
			}, () => Spaces.redirect(this.dataset.listUrl));
		})
		.on('switchToggle', '[data-action="ai_bot_set_enabled"]', function (e) {
			runToggleAction(e, 'chat.aiBots.updateInstallation', {
				Rid: this.dataset.roomId,
				Bot_id: this.dataset.botId,
			});
		})
		.on('switchToggle', '[data-action="ai_bot_character"]', async function (e) {
			const error = await runToggleAction(e, 'chat.aiBots.setCharacterEnabled', {
				Bot_id: this.dataset.botId,
			});
			if (!error && this.isConnected)
				page_loader.reload();
		});
});
