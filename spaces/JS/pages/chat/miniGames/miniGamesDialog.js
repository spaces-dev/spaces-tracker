import module from "module";
import pageLoader from '../../../ajaxify';
import { getDialogById } from '../../../widgets/dialog';
import { useIframePort } from "./iframePort";
import { snakeToCamelCase } from "../../../utils/string";
import { useMiniGamesPayment } from "./payment";
import { L } from "../../../core/l10n";
import { reachGoal } from "../../../metrics/track";
import { showToast } from "../../../widgets/toaster";

const CLOSE_TIMEOUT = 1500;

let miniGamesDialog;
let dialogCloseTimer;
let dialogCloseRequested;
let allowCloseDialog;
let paymentForm;
let loginToken;

const tpl = {
	loader() {
		return `
			<div class="dialog__shadow mini-games-loader">
				<svg viewBox="0 -960 960 960" xmlns="http://www.w3.org/2000/svg" width="48" height="48" fill="currentColor">
					<path d="M325-111.5q-73-31.5-127.5-86t-86-127.5Q80-398 80-480.5t31.5-155q31.5-72.5 86-127t127.5-86Q398-880 480-880q17 0 28.5 11.5T520-840q0 17-11.5 28.5T480-800q-133 0-226.5 93.5T160-480q0 133 93.5 226.5T480-160q133 0 226.5-93.5T800-480q0-17 11.5-28.5T840-520q17 0 28.5 11.5T880-480q0 82-31.5 155t-86 127.5q-54.5 54.5-127 86T480.5-80Q398-80 325-111.5Z"/>
				</svg>
			</div>
		`;
	}
};

module.on("componentpage", async () => {
	const main = $('#main');
	if (hasForeignChallengeLink(main[0]))
		reachGoal("mini_games_challenge_show");
	if (miniGamesDialog) {
		if (hasInviteCode()) {
			await miniGamesDialog.expand();
			handleInviteCode();
		}
	} else {
		initMiniGames();
	}

	main.action('mini_game_open', function (e) {
		e.preventDefault();
		if (miniGamesDialog) {
			port.send({
				type: 'GAME_INVITE',
				context: 'spaces',
				...JSON.parse(this.dataset.miniGamesInvite),
			});
			miniGamesDialog.expand();
		} else {
			const dialog = getDialogById("mini_games_dialog");
			dialog.open({}, this);
		}
	});

	main.action('mini_games_profile_open', function (e) {
		e.preventDefault();
		if (miniGamesDialog) {
			port.send(JSON.parse(this.dataset.gamePayload));
			miniGamesDialog.expand();
		} else {
			const dialog = getDialogById("mini_games_dialog");
			dialog.open({}, this);
		}
	});

	main.action('mini_game_request', async function (e) {
		e.preventDefault();
		const button = this;
		const request = JSON.parse(button.dataset.miniGamesRequest);
		const widget = document.getElementById('mini_games_dialog');
		const widgetUrl = new URL(widget.dataset.url);
		const requestUrl = new URL(request.path, widgetUrl);

		button.disabled = true;
		try {
			const response = await fetch(requestUrl, {
				method: request.method,
				credentials: 'omit',
				referrerPolicy: 'no-referrer',
				headers: { Authorization: `Bearer ${widget.dataset.token}` },
			});
			if (!response.ok)
				throw new Error('Mini-games activity action failed');
		} catch (error) {
			button.disabled = false;
			showToast({
				severity: "error",
				// l10n context="game-activity-action"
				text: L('Не удалось выполнить действие.')
			});
		}
	});

	main.action('mini_game_start', async function (e) {
		e.preventDefault();
		const button = this;
		button.disabled = true;
		const error = await requestActivityStart(JSON.parse(button.dataset.miniGamesStart));
		if (error?.retryAfterMs) {
			setTimeout(() => {
				button.disabled = false;
			}, error.retryAfterMs);
			showToast({ severity: "error", text: error.error });
			return;
		}

		button.disabled = false;
		if (!error)
			return;
		if (error.code === 'E_GUEST_SIGN_UP_REQUIRED') {
			openSignUp();
			return;
		}
		showToast({
			severity: "error",
			// l10n context="game-activity-action"
			text: L('Не удалось выполнить действие.')
		});
	});
});

const port = useIframePort((payload) => {
	switch (payload.type) {
		case "REQUEST_AUTH_TOKEN": {
			port.send({
				type: 'AUTH_TOKEN',
				token: miniGamesDialog.element().dataset.token,
				context: 'spaces',
				lang: Spaces.params.lang,
			});
			handleGamePayload();
			handleInviteCode();
			break;
		}

		case "NAVIGATE_TO_URL": {
			miniGamesDialog.collapse();
			if (!pageLoader.loadPage({ url: payload.url }))
				window.open(payload.url, '_blank', 'noopener,noreferrer');
			break;
		}

		case "IFRAME_CLOSE_RECEIVED":
		case "IFRAME_CLOSE_AWAITING_USER": {
			clearDialogCloseTimer();
			break;
		}

		case "IFRAME_CLOSE_CONFIRMED": {
			closeDialogImmediately();
			break;
		}

		case "IFRAME_CLOSE_CANCELLED": {
			clearDialogCloseTimer();
			dialogCloseRequested = false;
			allowCloseDialog = false;
			miniGamesDialog.expand();
			break;
		}

		case "OPEN_HOST_SIGN_UP": {
			closeDialogImmediately();
			openSignUp();
			break;
		}

		case "PAYMENT_REQUEST": {
			paymentForm.request(payload);
			break;
		}

		case "COLOR_BY_NUMBER_RESULT_SHARE": {
			port.send({
				type: 'COLOR_BY_NUMBER_RESULT_SHARE_ACK',
				requestId: payload.requestId,
			});
			shareColoring(payload);
			break;
		}

		case "COLOR_BY_NUMBER_RESULT_READY":
			break;

		case "WEBVIEW_GAME_PREVIEW": {
			// Что-то для android
			break;
		}

		case "LOCK_COLLAPSE":
			miniGamesDialog.setCollapsible(!payload.shouldLock);
			if (payload.shouldLock && miniGamesDialog.isCollapsed())
				miniGamesDialog.expand();
			break;

		default: {
			console.error("[mini-games] unknown message:", payload);
			break;
		}
	}
});

async function shareColoring(payload) {
	const loader = $(tpl.loader()).appendTo(miniGamesDialog.content());
	const response = await Spaces.asyncApi("app.miniGames.shareColoring", {
		CK: null,
		shareToken: payload.actions.paint.message.shareToken,
	}, { requestId: "mini_games_share_coloring" });
	loader.remove();
	if (!response)
		return;
	if (response.code != 0) {
		showToast({
			severity: "error",
			text: Spaces.apiError(response),
		});
		return;
	}

	const url = new URL(response.url, location.origin);
	// l10n context="coloring-share-text"
	url.searchParams.set("text", L("Моя раскраска. <link>Раскрасить такую же</link>", {
		link: (content) => `[url=${payload.shareUrl}]${content}[/url]`
	}));
	miniGamesDialog?.collapse();
	if (!pageLoader.loadPage({ url: url.toString() }))
		location.href = url.toString();
}

async function requestActivityStart(start) {
	const widget = document.getElementById('mini_games_dialog');
	try {
		const response = await fetch(new URL(`/api/games/${start.activityName}/activity-lobby`, widget.dataset.url), {
			method: 'POST',
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
			headers: {
				'Content-Type': 'application/json',
				'Accept-Language': Spaces.params.lang,
				Authorization: `Bearer ${widget.dataset.token}`,
			},
			body: JSON.stringify({
				createIfMissing: true,
				activityOptions: start.activityOptions,
			}),
		});
		return response.ok ? undefined : await response.json();
	} catch {
		return {};
	}
}

function openSignUp() {
	pageLoader.loadPage({ url: Spaces.prepareLink('/registration/new/?Link_id=::link_id::') });
}

function initMiniGames() {
	// на профиле шаблон могут отрисовать и рейтинг, и итоги года: второй экземпляр не трогаем
	if (document.getElementById('mini_games_dialog'))
		return;

	dialogCloseRequested = false;
	allowCloseDialog = false;

	const dialogElement = document.querySelector('#mini_games_dialog_template');
	if (!dialogElement)
		return;
	dialogElement.id = 'mini_games_dialog';
	dialogElement.addEventListener('dialog:beforeOpen', handleDialogBeforeOpen);
	dialogElement.addEventListener('dialog:expanded', () => {
		port.send({ type: 'WINDOW_COLLAPSED', collapsed: false });
	});
	dialogElement.addEventListener('dialog:collapsed', () => {
		port.send({ type: 'WINDOW_COLLAPSED', collapsed: true });
	});
	dialogElement.addEventListener('dialog:beforeClose', handleDialogBeforeClose);
	dialogElement.addEventListener('dialog:afterClose', handleDialogClose);

	if (hasInviteCode()) {
		const dialog = getDialogById(dialogElement.id);
		dialog.open({}, document.createElement('div'));
	}
}

function handleDialogBeforeOpen(e) {
	miniGamesDialog = e.detail.dialog;
	if (Spaces.params.nid)
		Spaces.api("app.enter", { App_id: miniGamesDialog.element().dataset.appId });
	paymentForm = useMiniGamesPayment(port, miniGamesDialog.$content());

	const iframeUrl = new URL(miniGamesDialog.element().dataset.url);
	const src = miniGamesDialog.opener().dataset.src ?? miniGamesDialog.element().dataset.src;
	if (src)
		iframeUrl.searchParams.set("src", src);

	const iframe = document.createElement('iframe');
	iframe.src = iframeUrl.toString();
	iframe.width = '100%';
	iframe.height = '100%';
	iframe.allow = "clipboard-write; clipboard-read; camera; microphone; geolocation; accelerometer; gyroscope; magnetometer; device-orientation; autoplay;"
	iframe.setAttribute('allowfullscreen', '');

	miniGamesDialog.content().appendChild(iframe);
	port.bind(iframe);
}

function handleDialogBeforeClose(e) {
	if (allowCloseDialog)
		return;
	e.preventDefault();
	if (dialogCloseRequested)
		return;

	dialogCloseRequested = true;
	paymentForm.cancel();

	dialogCloseTimer = setTimeout(() => {
		console.warn(`[mini-games] IFRAME_CLOSE timeout`);
		closeDialogImmediately();
	}, CLOSE_TIMEOUT);
	port.send({ type: 'IFRAME_CLOSE' });
}

function handleDialogClose() {
	clearDialogCloseTimer();
	port.unbind();
	$(miniGamesDialog.content()).html('');
	miniGamesDialog.setCollapsible(true);
	// после запуска с отдельным токеном возвращаем токен страницы
	if (loginToken !== undefined) {
		miniGamesDialog.element().dataset.token = loginToken;
		loginToken = undefined;
	}
	miniGamesDialog = undefined;
	paymentForm = undefined;
	dialogCloseRequested = false;
	allowCloseDialog = false;
}

// открывает мини-игры обычным диалогом с переданным токеном входа
export async function openWithToken(token, opener) {
	if (!document.getElementById('mini_games_dialog'))
		initMiniGames();

	const dialog = getDialogById('mini_games_dialog');
	const element = dialog.element();
	if (loginToken === undefined)
		loginToken = element.dataset.token;
	element.dataset.token = token;

	if (dialog.isOpen()) {
		const iframe = dialog.content().querySelector('iframe');
		if (iframe) {
			// iframe уже запросил AUTH_TOKEN, поэтому перезагружаем его с новым JWT
			const iframeSrc = iframe.src;
			iframe.src = 'about:blank';
			iframe.src = iframeSrc;
			if (dialog.isCollapsed())
				await dialog.expand();
			return;
		}
	}

	await dialog.open({}, opener);
}

function clearDialogCloseTimer() {
	if (!dialogCloseTimer)
		return;
	clearTimeout(dialogCloseTimer);
	dialogCloseTimer = undefined;
}

function closeDialogImmediately() {
	clearDialogCloseTimer();
	allowCloseDialog = true;
	miniGamesDialog.close();
}

function hasForeignChallengeLink(container) {
	const challengeLinks = [...container.querySelectorAll('a[href*="src=challenge"]')];
	return challengeLinks.some((link) => link.closest('.js-message').dataset.author !== Spaces.params.name);
}

function hasInviteCode() {
	const currentURL = new URL(location.href);
	return currentURL.searchParams.has("mini_game");
}

function handleGamePayload() {
	const gamePayload = miniGamesDialog.opener().dataset.gamePayload;
	if (gamePayload)
		port.send(JSON.parse(gamePayload));
}

function handleInviteCode() {
	// Инвайт из кнопки
	if (miniGamesDialog.opener().dataset.miniGamesInvite) {
		const inviteData = JSON.parse(miniGamesDialog.opener().dataset.miniGamesInvite);
		port.send({
			type: 'GAME_INVITE',
			context: 'spaces',
			...inviteData,
		});
	}

	// Инвайт из URL
	const currentURL = new URL(location.href);
	if (currentURL.searchParams.has("mini_game")) {
		const payload = {
			type: 'GAME_INVITE',
			gameName: currentURL.searchParams.get("mini_game"),
			context: 'spaces',
		};
		for (const [key, value] of [...currentURL.searchParams]) {
			if (!key.startsWith('mini_game_'))
				continue;
			payload[snakeToCamelCase(key.replace(/^mini_game_/, ''))] = value;
			currentURL.searchParams.delete(key);
		}
		currentURL.searchParams.delete("mini_game");
		if (currentURL.searchParams.get("src") === "challenge") {
			reachGoal("mini_games_challenge_open");
			currentURL.searchParams.delete("src");
		}

		port.send(payload);
		history.replaceState(history.state, document.title, currentURL.toString());
		return;
	}
}
