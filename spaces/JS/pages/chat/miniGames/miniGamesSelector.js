import module from "module";
import { L } from "../../../core/l10n";
import { getNearestPopper, getPopperById } from "../../../widgets/popper";
import { showToast } from "../../../widgets/toaster";
import { useIframePort } from "./iframePort";
import { useMiniGamesPayment } from "./payment";

const DEFAULT_MENU_HEIGHT = 360;
const CLOSE_TIMEOUT = 1500;
const CHAT_HINT_STORAGE_KEY = `mini-games-chat-hint:${Spaces.params.nid}`;

module.on("componentpage", () => {
	const gameSelector = getPopperById("mini_games_selector");
	const hasHint = document.getElementById("mini_games_chat_hint") != null;
	const gameButton = document.querySelector('[data-popper-id="mini_games_selector"]');
	let closeTimer;
	let closeRequested = false;
	let allowClose = false;
	let challenge;
	const currentURL = new URL(location.href);
	const openFromUrl = currentURL.searchParams.has("Mg_launch");

	const clearCloseTimer = () => {
		if (!closeTimer)
			return;
		clearTimeout(closeTimer);
		closeTimer = undefined;
	};

	const closeImmediately = () => {
		clearCloseTimer();
		allowClose = true;
		gameSelector.close();
	};

	const port = useIframePort((payload) => {
		switch (payload.type) {
			case "REQUEST_AUTH_TOKEN": {
				port.send({
					type: 'AUTH_TOKEN',
					token: gameSelector.element().dataset.token,
					context: 'spaces',
					lang: Spaces.params.lang,
				});
				break;
			}

			case "MINI_GAMES_WIDGET_READY": {
				gameSelector.element().classList.remove('mini-games-selector--is-loading');
				break;
			}

			case "MINI_GAMES_SELECTED": {
				if (challenge?.messageId) {
					sendChallengeMessage(challenge, payload);
					window.scrollTo({ top: 0, behavior: 'smooth' });
				} else if (challenge) {
					sendProfileChallenge(challenge, payload);
				}
				closeImmediately();
				break;
			}

			case "MINI_GAMES_WIDGET_CLOSE": {
				closeImmediately();
				break;
			}

			case "IFRAME_CLOSE_RECEIVED": {
				clearCloseTimer();
				break;
			}

			case "IFRAME_CLOSE_CONFIRMED": {
				closeImmediately();
				break;
			}

			case "IFRAME_CLOSE_CANCELLED": {
				clearCloseTimer();
				closeRequested = false;
				allowClose = false;
				break;
			}

			case "PAYMENT_REQUEST": {
				paymentForm.request(payload);
				break;
			}

			case "MG_ERROR": {
				console.error('[mini-games-selector] error:', payload.code, payload.message)
				break;
			}

			default: {
				console.error("[mini-games-selector] unknown message:", payload);
				break;
			}
		}
	}, "MINI_GAMES_WIDGET");

	const paymentForm = useMiniGamesPayment(port, gameSelector.$content());
	if (hasHint && !openFromUrl && !localStorage.getItem(CHAT_HINT_STORAGE_KEY)) {
		const hint = getPopperById("mini_games_chat_hint");
		gameButton.addEventListener('click', () => hint.close());
		hint.element().addEventListener('click', () => gameSelector.open({}, gameButton));
		gameSelector.on('afterOpen', () => localStorage.setItem(CHAT_HINT_STORAGE_KEY, '1'));
		hint.open({}, gameButton);
	}

	const updateMenuHeight = () => {
		const iframe = gameSelector.content().querySelector('iframe');
		const iframeHeight = Math.min(DEFAULT_MENU_HEIGHT, window.innerHeight - 50);
		iframe.height = `${iframeHeight}px`;
	};

	gameSelector.on('beforeOpen', () => {
		if (Spaces.params.nid)
			Spaces.api("app.enter", { App_id: gameSelector.element().dataset.appId });
		const excludeGames = JSON.parse(gameButton.dataset.excludeGames ?? `[]`);
		const includeGames = JSON.parse(gameButton.dataset.includeGames ?? `[]`);
		const hideOffline = JSON.parse(gameButton.dataset.hideOffline ?? `[]`);

		const iframeUrl = new URL(`${gameSelector.element().dataset.url}/activity-starter-widget.html`);
		iframeUrl.searchParams.set("lang", Spaces.params.lang);
		if (gameSelector.element().dataset.src)
			iframeUrl.searchParams.set("src", gameSelector.element().dataset.src);
		if (gameButton.dataset.opponentId)
			challenge = { ...gameButton.dataset };
		if (challenge) {
			iframeUrl.searchParams.set("mode", "challenge");
			iframeUrl.searchParams.set("opponentId", challenge.opponentId);
		}

		for (const game of excludeGames)
			iframeUrl.searchParams.append("excludeGames", game);
		for (const game of includeGames)
			iframeUrl.searchParams.append("includeGames", game);
		for (const game of hideOffline)
			iframeUrl.searchParams.append("hideOffline", game);

		gameSelector.element().classList.add('mini-games-selector--is-loading');
		const iframe = document.createElement('iframe');
		iframe.src = iframeUrl.toString();
		iframe.width = '100%';
		iframe.height = Math.round(window.innerHeight / 2) + "px";
		iframe.allow = "clipboard-write; clipboard-read; camera; microphone; geolocation; accelerometer; gyroscope; magnetometer; device-orientation; autoplay;"
		iframe.setAttribute('allowfullscreen', '');
		port.bind(iframe);
		gameSelector.content().appendChild(iframe);
		updateMenuHeight();
		window.addEventListener('resize', updateMenuHeight);
	});
	gameSelector.on("beforeClose", (e) => {
		if (allowClose)
			return;
		e.preventDefault();
		if (closeRequested)
			return;

		closeRequested = true;
		paymentForm.cancel();
		closeTimer = setTimeout(() => {
			console.warn(`[mini-games-selector] IFRAME_CLOSE timeout`);
			closeImmediately();
		}, CLOSE_TIMEOUT);
		port.send({ type: 'IFRAME_CLOSE' });
	});
	gameSelector.on("afterClose", () => {
		clearCloseTimer();
		closeRequested = false;
		allowClose = false;
		challenge = undefined;
		paymentForm.cancel();
		port.unbind();
		gameSelector.content().innerHTML = '';
		window.removeEventListener('resize', updateMenuHeight);
	});

	$('#main').action('mini_games_challenge', function (e) {
		e.preventDefault();
		challenge = { ...this.dataset };
		gameSelector.open({}, getNearestPopper(this).opener());
	});

	if (openFromUrl) {
		currentURL.searchParams.delete("Mg_launch");
		history.replaceState(history.state, document.title, currentURL.toString());
		gameSelector.open({}, gameButton);
	}

	return () => {
		closeImmediately();
		port.unbind();
		window.removeEventListener('resize', updateMenuHeight);
	};
});

function getChallengeText(payload) {
	const playUrl = new URL("/chat/join_game/", location.origin);
	playUrl.searchParams.set("mini_game", payload.activityName);
	playUrl.searchParams.set("mini_game_activity_session_id", payload.activitySessionId);
	if (payload.inviteCode)
		playUrl.searchParams.set("mini_game_invite_code", payload.inviteCode);
	playUrl.searchParams.set("src", "challenge");

	return L("Давай сыграем в {game}. <link>Сыграть</link>", {
		game: getGameTitle(payload.activityName),
		link: (content) => `[url=${playUrl}]${content}[/url]`
	});
}

function getGameTitle(gameName) {
	// l10n-set context="mini-game-title"
	const titles = {
		"checkers": L("Шашки"),
		"chess": L("Шахматы"),
		"find-cat": L("Найти Кота"),
		"find-differences": L("Найди отличия"),
		"find-objects": L("Поиск предметов"),
		"match3-battle": L("Битва три-в-ряд"),
		"pool": L("Бильярд"),
		"worms-armageddon": L("Червячки"),
	};
	return titles[gameName] ?? L("Мини-игры");
	// l10n-reset
}

async function sendProfileChallenge(challenge, payload) {
	const rooms = JSON.parse(challenge.rooms);
	const room = rooms[payload.activityName] ?? rooms.default;
	const text = getChallengeText(payload);
	let response = await Spaces.asyncApi("chat.sendMessage", {
		CK: null,
		Rid: room.id,
		to: challenge.opponentName,
		To_user_id: challenge.opponentId,
		msg: text,
	});
	if (response.code != 0) {
		response = await Spaces.asyncApi("mail.sendMessage", {
			CK: null,
			user: challenge.opponentName,
			texttT: text,
		});
	}
	if (response.code != 0) {
		showToast({
			severity: "error",
			text: Spaces.apiError(response),
		});
	}
	Spaces.redirect(room.url);
}

async function sendChallengeMessage(challenge, payload) {
	const response = await Spaces.asyncApi("chat.sendMessage", {
		CK: null,
		Rid: challenge.roomId,
		to: challenge.opponentName,
		To_user_id: challenge.opponentId,
		A_msg_id: challenge.messageId,
		msg: getChallengeText(payload),
	});
	if (response.code != 0) {
		showToast({
			severity: "error",
			text: Spaces.apiError(response),
		});
	}
}
