import module from 'module';
import $ from '../../../jquery';
import Spaces from '../../../spacesLib';
import { runBotAction, setLinkLoading, showActionError } from './action';

async function runLinkAction(link, method, onDone) {
	if ($(link).data('busy'))
		return;

	setLinkLoading(link, true);
	const error = await runBotAction(method, {
		Rid: link.dataset.roomId,
		Bot_id: link.dataset.botId,
	});
	if (error) {
		setLinkLoading(link, false);
		showActionError(error);
		return;
	}
	onDone();
}

module.on('componentpage', () => {
	$('#main')
		.action('ai_bot_install', function (e) {
			e.preventDefault();
			runLinkAction(this, 'chat.aiBots.install', () => Spaces.redirect(this.dataset.viewUrl));
		})
		.action('ai_bot_remove', function (e) {
			e.preventDefault();
			runLinkAction(this, 'chat.aiBots.remove', () => Spaces.redirect(this.dataset.listUrl));
		})
		.on('switchToggle', '[data-action="ai_bot_set_enabled"]', async function (e) {
			e.preventDefault();
			const toggle = this;
			const { state, setState, setBusy } = e.detail;
			setBusy(true);
			const error = await runBotAction('chat.aiBots.updateInstallation', {
				Rid: toggle.dataset.roomId,
				Bot_id: toggle.dataset.botId,
				Enabled: state ? 1 : 0,
			});
			setBusy(false);
			if (error) {
				setState(!state);
				showActionError(error);
			}
		});
});
