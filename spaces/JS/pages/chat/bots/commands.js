import module from 'module';
import $ from '../../../jquery';
import { Chat } from '../../../chat';
import Spaces from '../../../spacesLib';
import { L } from '../../../core/l10n';
import { html_wrap } from '../../../utils';
import { getPopperById } from '../../../widgets/popper';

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

module.on('componentpage', () => {
	const form = document.getElementById('chat_msg_form');
	const textarea = document.getElementById('text');
	const highlight = document.getElementById('ai_bot_command_highlight');
	const button = form.querySelector('.js-action_link[data-action="ai_bot_commands"]');
	const buttonIcon = button.querySelector('.js-ico');
	const popper = getPopperById('ai_bot_commands');
	const list = popper.content();
	let commandsLoadTime = 0;
	let currentQuery = '';
	let activeIndex = 0;
	let previousValue = textarea.value;
	let autoRecipientId = 0;
	let replyTarget;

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

	const getTypedCommand = () => {
		const token = textarea.value.match(/^\/[a-z_]+(@\S+)?(?=\s|$)/i)?.[0];
		return token ? findCommand(token) : undefined;
	};

	const getRecipient = () => {
		return {
			name: form.elements.to.value,
			userId: Number(form.elements.To_user_id.value),
			msgId: form.elements.A_msg_id.value,
			isPrivate: form.elements.Private.value == 1,
		};
	};

	const updatePrivateRecipient = () => {
		const command = getTypedCommand();
		const botUserId = command?.dataset.private == 1 ? Number(command.dataset.userid) : 0;
		const recipientId = Number(form.elements.To_user_id?.value);
		if (recipientId != autoRecipientId) {
			if (!botUserId)
				return;
			replyTarget = recipientId ? getRecipient() : undefined;
		} else if (botUserId == recipientId) {
			return;
		}

		autoRecipientId = botUserId;
		if (botUserId) {
			Chat.addRecipient(command.dataset.name, botUserId, true, false, replyTarget?.msgId, true);
			return;
		}
		if (replyTarget) {
			Chat.addRecipient(replyTarget.name, replyTarget.userId, replyTarget.isPrivate, false, replyTarget.msgId);
		} else {
			Chat.removeRecipient();
		}
		replyTarget = undefined;
	};

	const updateHighlight = () => {
		const token = getSelectedToken(textarea.value);
		highlight.hidden = !token;
		if (!token)
			return;

		highlight.innerHTML = tpl.highlight(token);
		highlight.scrollTop = textarea.scrollTop;
	};

	const setActiveCommand = (index) => {
		const commands = getVisibleCommands();
		activeIndex = index;
		commands.forEach((item, i) => item.classList.toggle('bot-command--active', i == index));
		commands[index]?.scrollIntoView({ block: 'nearest' });
	};

	const filterCommands = (query) => {
		for (const item of getCommands())
			item.classList.toggle('hide', !item.textContent.toLowerCase().includes(query));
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
		const response = await Spaces.asyncApi('chat.aiBots.commands', { Rid: popper.element().dataset.roomId });
		if (response.code != 0) {
			commandsLoadTime = 0;
			if (!getCommands().length)
				list.innerHTML = tpl.error(Spaces.apiError(response));
			return;
		}
		list.innerHTML = response.commands;
		if (popper.isOpen())
			filterCommands(currentQuery);
		updateHighlight();
		updatePrivateRecipient();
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
		updatePrivateRecipient();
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
		const item = e.target.closest('.js-bot_command');
		if (!item)
			return;
		e.preventDefault();
		selectCommand(item);
	};

	const handleBlur = () => popper.close();

	const handleScroll = () => {
		highlight.scrollTop = textarea.scrollTop;
	};

	const handlePopperOpen = () => buttonIcon.classList.replace('ico_chat_robot', 'ico_chat_robot_black');

	const handlePopperClose = () => buttonIcon.classList.replace('ico_chat_robot_black', 'ico_chat_robot');

	const handleSubmit = () => {
		autoRecipientId = 0;
		replyTarget = undefined;
	};

	const handleRemoveRecipient = (e) => {
		const command = getTypedCommand();
		if (command?.dataset.private != 1)
			return;
		if (command.dataset.userid != e.detail.userId)
			return;

		autoRecipientId = 0;
		replyTarget = undefined;
		textarea.value = textarea.value.replace(/^\/\S*\s?/, '');
		textarea.dispatchEvent(new Event('input', { bubbles: true }));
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
	form.addEventListener('chat:removeRecipient', handleRemoveRecipient);
	popper.on('afterOpen', handlePopperOpen);
	popper.on('afterClose', handlePopperClose);
	$('#main').action('ai_bot_commands', toggleCommands);
	$('#main').action('ai_bot_command', insertCommand);
	loadCommands();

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
		form.removeEventListener('chat:removeRecipient', handleRemoveRecipient);
		popper.off('afterOpen', handlePopperOpen);
		popper.off('afterClose', handlePopperClose);
	};
});
