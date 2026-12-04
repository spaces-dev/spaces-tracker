import $ from '../../../jquery';
import Spaces from '../../../spacesLib';
import * as pushstream from '../../../core/lp';
import { L } from '../../../core/l10n';
import { showToast } from '../../../widgets/toaster';

export async function runBotRequest(method, params) {
	const requestId = Date.now();
	const listenerId = `ai_bot_action_${requestId}`;
	let timer;
	const stopWaiting = () => {
		clearTimeout(timer);
		pushstream.off('message', listenerId);
	};
	const result = new Promise((resolve) => {
		timer = setTimeout(() => {
			stopWaiting();
			resolve({ error: L('Не удалось дождаться результата. Обновите страницу.') });
		}, 120000);
		pushstream.on('message', listenerId, (message) => {
			if (message.act != pushstream.TYPES.AI_BOT_ACTION_DONE)
				return;
			if (message.requestId != requestId)
				return;

			stopWaiting();
			resolve(message);
		});
	});
	const response = await Spaces.asyncApi(method, {
		CK: null,
		Request_id: requestId,
		...params,
	});
	if (response.code != 0) {
		stopWaiting();
		return { error: Spaces.apiError(response) };
	}
	return result;
}

export async function runBotAction(method, params) {
	const { error } = await runBotRequest(method, params);
	return error;
}

export function setLinkLoading(link, loading) {
	$(link).data('busy', loading);
	link.classList.toggle('stnd-link_disabled', loading);
	link.querySelector('.js-ico').classList.toggle('ico_spinner', loading);
}

export function showActionError(text) {
	showToast({
		severity: 'error',
		text,
	});
}

export async function runLinkAction(link, method, params, onDone) {
	if ($(link).data('busy'))
		return;

	setLinkLoading(link, true);
	const error = await runBotAction(method, params);
	if (!link.isConnected)
		return;
	if (error) {
		setLinkLoading(link, false);
		showActionError(error);
		return;
	}
	onDone();
}

export async function runToggleAction(e, method, params) {
	e.preventDefault();
	const { state, setState, setBusy } = e.detail;
	setBusy(true);
	const error = await runBotAction(method, {
		Enabled: state ? 1 : 0,
		...params,
	});
	setBusy(false);
	if (error) {
		setState(!state);
		showActionError(error);
	}
	return error;
}

export async function saveToggle(e, method, params) {
	e.preventDefault();
	const { state, setState, setBusy } = e.detail;
	setBusy(true);
	const response = await Spaces.asyncApi(method, {
		CK: null,
		Enabled: state ? 1 : 0,
		...params,
	});
	setBusy(false);
	if (response.code != 0) {
		setState(!state);
		showActionError(Spaces.apiError(response));
	}
}
