import module from 'module';
import $ from '../../../jquery';
import Spaces from '../../../spacesLib';
import * as pushstream from '../../../core/lp';
import { L } from '../../../core/l10n';
import { html_wrap } from '../../../utils';
import { getPopperById } from '../../../widgets/popper';
import { updateEnergy } from './energy';

const QUERY_REGEXP = /^\/([a-z_]{0,24}(@\S*)?)$/i;

const tpl = {
	loader() {
		return `
			<div class="dropdown-content">
				<div class="content-item3 grey">
					<span class="ico ico_spinner"></span>
					${L('Загрузка...')}
				</div>
			</div>
		`;
	},
	error(message) {
		return `
			<div class="dropdown-content">
				<div class="content-item3 red">${message}</div>
			</div>
		`;
	},
	highlight(token) {
		return `<span class="bot-command-highlight__token">${html_wrap(token)}</span>`;
	},
};

function formatRemainingTime(seconds) {
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const secondText = String(seconds % 60).padStart(2, '0');
	if (hours > 0)
		return `${hours}:${String(minutes).padStart(2, '0')}:${secondText}`;
	return `${minutes}:${secondText}`;
}

module.on('componentpage', () => {
	const form = document.getElementById('chat_msg_form');
	const textarea = document.getElementById('text');
	const textareaWrapper = textarea.closest('.js-textarea_wrapper');
	const highlight = document.getElementById('ai_bot_command_highlight');
	const declineHint = document.getElementById('ai_bot_decline_hint');
	const button = form.querySelector('.js-action_link[data-action="ai_bot_commands"]');
	const buttonIcon = button.querySelector('.js-ico');
	const popper = getPopperById('ai_bot_commands');
	const list = popper.content();
	let commandsLoadTime = 0;
	let currentQuery = '';
	let activeIndex = 0;
	let previousValue = textarea.value;
	let declineToken;
	const mayDecline = new Map();
	const buttonGameTimer = document.getElementById('ai_bot_game_timer');

	const updateGameTimers = () => {
		for (const timer of [buttonGameTimer, ...list.querySelectorAll('.js-bot_game_timer')]) {
			const seconds = Math.ceil(Number(timer.dataset.endsAt) - Date.now() / 1000);
			timer.hidden = !(seconds > 0);
			if (seconds > 0)
				timer.textContent = formatRemainingTime(seconds);
		}
	};

	const getQuery = () => {
		const match = textarea.value.slice(0, textarea.selectionStart).match(QUERY_REGEXP);
		return match ? match[1].toLowerCase() : undefined;
	};

	const getCommands = () => [...list.querySelectorAll('.js-bot_command')];

	const getVisibleCommands = () => getCommands().filter((item) => !item.classList.contains('hide'));

	const isCommandToken = (item, token) => {
		return token.includes('@') ? item.dataset.token == token : item.dataset.token.startsWith(`${token}@`);
	};

	const findCommand = (token) => {
		const commands = getCommands().filter((item) => isCommandToken(item, token));
		return commands.length == 1 ? commands[0] : undefined;
	};

	const getSelectedToken = (value) => {
		const token = value.match(/^\/[a-z_]+(@\S+)?(?=\s)/i)?.[0];
		if (!token)
			return undefined;
		return findCommand(token) ? token : undefined;
	};

	const getMissingNeedError = () => {
		const value = textarea.value.trim();
		const token = value.match(/^\/[a-z_]+(@\S+)?(?=\s|$)/i)?.[0];
		if (!token)
			return undefined;
		const command = findCommand(token);
		if (!command)
			return undefined;
		if (command.dataset.needsText == 1 && !value.slice(token.length).trim())
			return L('Напишите текст после команды.');
		if (command.dataset.needsReply == 1 && !Number(form.elements.A_msg_id?.value))
			return L('Ответьте этой командой на сообщение.');
		return undefined;
	};

	const getRelationshipKey = (command) => `${command.dataset.botId}:${command.dataset.private}`;

	const loadRelationships = () => {
		const commands = new Map();
		for (const command of getCommands()) {
			if (command.dataset.canDecline == 1)
				commands.set(getRelationshipKey(command), command);
		}
		commands.forEach(async (command, key) => {
			const response = await Spaces.asyncApi('chat.aiBots.relationship', {
				Rid: popper.element().dataset.roomId,
				Bot_id: command.dataset.botId,
				Private: command.dataset.private,
			});
			if (response.code == 0)
				mayDecline.set(key, response.relationship.mayDeclineCommands);
		});
	};

	const updateDeclineHint = (command) => {
		const token = command?.dataset.token;
		if (token == declineToken)
			return;
		declineToken = token;
		const canDecline = command?.dataset.canDecline == 1;
		declineHint.hidden = !(canDecline && mayDecline.get(getRelationshipKey(command)));
	};

	const updateHighlight = () => {
		const token = getSelectedToken(textarea.value);
		const command = token && findCommand(token);
		const isPrivate = !!token?.includes('@') && command.dataset.private == 1;
		textareaWrapper.classList.toggle('text-input__wrap--bot-private', isPrivate);
		highlight.hidden = !token;
		updateDeclineHint(command);
		if (!token)
			return;

		highlight.innerHTML = tpl.highlight(token);
		highlight.scrollTop = textarea.scrollTop;
	};

	const setActiveCommand = (index) => {
		const commands = getVisibleCommands();
		activeIndex = index;
		commands.forEach((item, i) => item.classList.toggle('bot-command--active', i == index));
		if (index == 0) {
			list.querySelector('.js-bot_commands')?.scrollTo(0, 0);
		} else {
			commands[index]?.scrollIntoView({ block: 'nearest' });
		}
	};

	const filterCommands = (query) => {
		for (const item of getCommands())
			item.classList.toggle('hide', !item.textContent.toLowerCase().includes(query));
		for (const item of list.querySelectorAll('.js-bot_commands_energy'))
			item.classList.toggle('hide', !!query);
		list.querySelector('.js-bot_commands_empty')?.classList.toggle('hide', getVisibleCommands().length > 0);
		setActiveCommand(0);

		const isLoaded = !!list.querySelector('.js-bot_commands');
		if (isLoaded && !getCommands().length) {
			popper.close();
			return;
		}
		if (popper.isOpen())
			return;

		popper.open({ closeOnBodyClick: document.activeElement != textarea }, button);
	};

	const loadCommands = async () => {
		commandsLoadTime = Date.now();
		if (!getCommands().length)
			list.innerHTML = tpl.loader();
		const response = await Spaces.asyncApi('chat.aiBots.commands', {
			Rid: popper.element().dataset.roomId,
			Link_id: Spaces.params.link_id,
		});
		if (response.code != 0) {
			commandsLoadTime = 0;
			if (!getCommands().length)
				list.innerHTML = tpl.error(Spaces.apiError(response));
			return;
		}
		list.innerHTML = response.commands;
		buttonGameTimer.dataset.endsAt = list.querySelector('.js-bot_game_timer')?.dataset.endsAt || 0;
		updateGameTimers();
		for (const { user_id: userId, energy } of response.energies)
			updateEnergy(popper.element().dataset.roomId, userId, energy);
		if (popper.isOpen()) {
			filterCommands(currentQuery);
			loadRelationships();
		}
		updateHighlight();
	};

	const showCommands = (query) => {
		currentQuery = query;
		if (!popper.isOpen() && Date.now() - commandsLoadTime > 60 * 1000)
			loadCommands();
		filterCommands(query);
	};

	const updateCommands = () => {
		const query = getQuery();
		if (query === undefined) {
			popper.close();
			return;
		}
		showCommands(query);
	};

	const selectCommand = (item) => {
		textarea.focus();
		const rest = textarea.value.replace(/^\/\S*\s?/, '');
		textarea.value = `${item.dataset.token} ${rest}`;
		const caret = item.dataset.token.length + 1;
		textarea.setSelectionRange(caret, caret);
		textarea.dispatchEvent(new Event('input', { bubbles: true }));
	};

	const toggleCommands = (e) => {
		e.preventDefault();
		if (popper.isOpen()) {
			popper.close();
			return;
		}
		textarea.focus();
		showCommands('');
	};

	const keepInputFocus = (e) => e.preventDefault();

	const insertCommand = function (e) {
		e.preventDefault();
		selectCommand(this);
	};

	const removeBrokenToken = (e) => {
		if (!e.inputType?.startsWith('delete'))
			return false;
		const token = getSelectedToken(previousValue);
		if (!token)
			return false;

		const tokenPart = previousValue.slice(0, token.length + (previousValue[token.length] == ' ' ? 1 : 0));
		const rest = previousValue.slice(tokenPart.length);
		if (textarea.value.startsWith(tokenPart))
			return false;
		if (!textarea.value.endsWith(rest))
			return false;

		textarea.value = rest;
		textarea.setSelectionRange(0, 0);
		return true;
	};

	const handleInput = (e) => {
		if (removeBrokenToken(e)) {
			textarea.dispatchEvent(new Event('input', { bubbles: true }));
			return;
		}
		previousValue = textarea.value;
		updateHighlight();
		updateCommands();
	};

	const handleKeydown = (e) => {
		if (!popper.isOpen())
			return;
		if (e.key == 'Escape') {
			e.preventDefault();
			popper.close();
			return;
		}

		const commands = getVisibleCommands();
		if (!commands.length)
			return;
		if (e.key == 'ArrowDown' || e.key == 'ArrowUp') {
			e.preventDefault();
			const step = e.key == 'ArrowDown' ? 1 : -1;
			setActiveCommand((activeIndex + step + commands.length) % commands.length);
			return;
		}
		if (e.key == 'Enter' || e.key == 'Tab') {
			e.preventDefault();
			selectCommand(commands[activeIndex]);
		}
	};

	const handleListMousedown = (e) => {
		// Потеря фокуса полем закрыла бы палитру раньше перехода по ссылке.
		e.preventDefault();
		const item = e.target.closest('.js-bot_command');
		if (item)
			selectCommand(item);
	};

	const handleBlur = () => popper.close();

	const handleSubmit = (e) => {
		const error = getMissingNeedError();
		if (!error)
			return;
		e.preventDefault();
		e.stopPropagation();
		Spaces.view.setInputError($(textarea), error);
	};

	const handleScroll = () => {
		highlight.scrollTop = textarea.scrollTop;
	};

	const handlePopperOpen = () => {
		buttonIcon.classList.replace('ico_bots_robot', 'ico_bots_robot_black');
		loadRelationships();
	};

	const handlePopperClose = () => buttonIcon.classList.replace('ico_bots_robot_black', 'ico_bots_robot');

	const handlePushstreamMessage = (message) => {
		if (message.room_id != popper.element().dataset.roomId)
			return;
		if (message.act == pushstream.TYPES.AI_BOT_GAME_CHANGED)
			loadCommands();
		if (message.act == pushstream.TYPES.AI_BOT_ENERGY_CHANGED)
			commandsLoadTime = 0;
	};

	textarea.addEventListener('input', handleInput);
	textarea.addEventListener('click', updateCommands);
	textarea.addEventListener('keydown', handleKeydown);
	textarea.addEventListener('blur', handleBlur);
	textarea.addEventListener('scroll', handleScroll);
	$(textarea).on('change', handleInput);
	list.addEventListener('mousedown', handleListMousedown);
	button.addEventListener('mousedown', keepInputFocus);
	form.addEventListener('submit', handleSubmit);
	popper.on('afterOpen', handlePopperOpen);
	popper.on('afterClose', handlePopperClose);
	pushstream.on('message', 'ai_bot_commands', handlePushstreamMessage);
	$('#main').action('ai_bot_commands', toggleCommands);
	$('#main').action('bot_command', insertCommand);
	loadCommands();
	const gameTimersInterval = setInterval(updateGameTimers, 1000);

	return () => {
		textarea.removeEventListener('input', handleInput);
		textarea.removeEventListener('click', updateCommands);
		textarea.removeEventListener('keydown', handleKeydown);
		textarea.removeEventListener('blur', handleBlur);
		textarea.removeEventListener('scroll', handleScroll);
		$(textarea).off('change', handleInput);
		list.removeEventListener('mousedown', handleListMousedown);
		button.removeEventListener('mousedown', keepInputFocus);
		form.removeEventListener('submit', handleSubmit);
		popper.off('afterOpen', handlePopperOpen);
		popper.off('afterClose', handlePopperClose);
		pushstream.off('message', 'ai_bot_commands');
		clearInterval(gameTimersInterval);
	};
});
