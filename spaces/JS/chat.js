import require from 'require';
import module from 'module';
import $ from './jquery';
import * as pushstream from './core/lp';
import Device from './device';
import {Spaces, Codes} from './spacesLib';
import page_loader from './ajaxify';
import notifications, { EVENT_TYPE } from './notifications';
import Toolbar from './form_toolbar';
import AttachSelector from './widgets/attach_selector';
import { html_wrap, ge } from './utils';
import { L, plural } from './core/l10n';
import { closeAllPoppers, getNearestPopper, getPopperById, hasOpenPoppers } from './widgets/popper';
import { isFullyVisibleOnScreen, waitTransitionEnd } from './utils/dom';
import { useKeyboardOpen } from './utils/useKeyboardOpen';
import { showToast } from './widgets/toaster';
import { addLoadingObject, finishLoadingObjects } from './widgets/mentions';
import { copyToClipboard } from './core/clipboard';

let focusIntersectionObserver;
let removeKeyboardOpenListener;
let sendMessageRequest;
let missedMessagesTimer;

var CHAT_REFRESH_INTERVAL = 30 * 1000;
// LP отсчитывает события с точностью до секунды и пропускает пришедшие в секунду загрузки страницы.
const MISSED_MESSAGES_DELAY = 1000;
var tpl = {
	recipient: function (data) {
		return '<span class="m">' +
				// l10n context="message-recipient"
				L('Для {name}', { name: data.name }) +
			'</span> <span class="ico ico_remove m pointer mb0" id="remove_recipient"></span>';
	},
	reply: function (data) {
		return '<span class="ico_buttons ico_buttons_close block-btn" id="chat_reply_remove" title="' + L('Отменить ответ') + '"></span>' +
			data.message;
	},
	userProperty: function (data) {
		return '' + 
			'<span class="s-property js-selected_user" data-name="' + html_wrap(data.name) + '">' + 
				html_wrap(data.name) + 
				'<input type="submit" name="rst_G" class="ico delete-btn js-selected_user_remove" value="." />' + 
			'</span>';
	},
	confirmCompl: function (data) {
		return '' + 
			'<div class="content-bl text help-block t_center">' +
				L('Вы уверены, что хотите отправить жалобу на {name}?', { name: `<b>${data.name}</b>` }) +
			'</div>' +
			'<table class="table__wrap">' + 
				'<tr>' + 
					'<td class="table__cell links-group links-group_attention table_cell_border" width="50%">' + 
						'<a href="#" class="list-link js-call_moder_confirm" data-name="' + html_wrap(data.name || '') + '" data-id="' + data.id + '">' + 
							'<span class="ico ico_att_red"></span>' + L('Отправить') + '</a>' +
					'</td>' + 
					'<td class="table__cell links-group links-group_grey table__cell_last" width="50%">' + 
						'<a href="#" class="list-link js-popper_close">' +
							'<span class="ico ico_history"></span>' + L('Отмена') + '</a>' + 
					'</td>' + 
				'</tr>' + 
			'</table>';
	},
	title: function (n) {
		return plural(n, {
			one: '+# новое сообщение',
			few: '+# новых сообщения',
			other: '+# новых сообщений'
		});
	},
	inputError: function (msg) {
		return '<div class="error__msg js-input_error">' + msg + '</div>';
	},
	spinner: function (msg) {
		var html = 
			'<div>' + 
				'<span class="ico ico_spinner"></span> <span class="grey">' + msg + '</span>' + 
			'</div>';
		return html;
	},
	hideAttachesError: function (data) {
		var html =
			'<div class="red">' +
				data.error + ' ' +
				'<a href="#" class="js-block_attaches" data-id="' + data.id + '"' +
					(data.state ? ' data-revert="1"' : '') + '>' +
					// l10n context="retry-action"
					L('Повторить.') +
				'</a>' +
			'</div>';
		return html;
	},
	captcha: function (data) { // TODO: получать с бекенда
		if (data.url) {
			var html = 
				'<div>' + 
					'<a href="' + data.url + '">' + 
						'<img src="' + data.url + '" alt="" />' + 
					'</a>' + 
				'</div>' + 
				(data.error ? '<div class="red pad_t_a">' + data.error + '</div>' : '') + 
				'<div class="pad_t_a">' + 
					L("Введите код:") + ' ' + 
					'<input type="text" name="captcha_code" size="4" value="" />' + 
				'</div>';
			return html;
		}
		return '';
	}
};

var chat_params, messages_queue,
	messages_list,
	last_refresh, // Метадата последнего обновления сообщений через API
	new_messages_cnt, unread_messages_cnt,
	classes = {
		inputWrapPersonal: 'text-input__wrap_personal-message',
		inputWrapPrivate: 'text-input__wrap_private-message',
		msgNoAvatar: 'message-block_no-avatar'
	};

var Chat = {
	init: function () {
		var self = this;
		
		page_loader.onShutdown("chat", function () {
			self.destroy();
		});
		
		new_messages_cnt = 0;
		unread_messages_cnt = 0;
		chat_params = $('#ChatPage').data();
		messages_list = $('#messages_place');
		
		messages_queue = {ids: [], loading: [], pag: false};
		last_refresh = {req: null, time: Date.now(), interval: null};
		
		if (notifications && chat_params)
			notifications.setNotifFilter(new RegExp('Rid=' + chat_params.roomId));
		
		const handlePrivateAnswer = (el) => {
			const is_private = el.hasClass('js-private_answer') || el.data('private');
			Chat.addRecipient(el.data('name'), el.data('userid'), is_private, el.data('znayko'), el.data('id'));
			closeAllPoppers();
			if (el.data('znayko'))
				$('#text').focus();
		};

		$('body').on('click.onRequest', '.js-personal_answer, .js-private_answer', function (e) {
			if (!document.getElementById('chat_msg_form'))
				return;
			e.preventDefault();
			handlePrivateAnswer($(this));
		});

		$('#main').on('click', '#chat_unread_notify_link', function (e) {
			e.preventDefault();
			
			var link = $('.pgn a[data-p="1"]');
			if (link.length) {
				link.click();
			} else {
				Spaces.redirect();
			}
		}).on('click', '.js-toggle_attaches', function (e) {
			e.preventDefault();
			
			var el = $(this),
				id = el.data('id'),
				msg = $('#msg' + id);
			msg.find('.js-attaches_list').toggleClass('hide');
		}).on('click', '.js-call_moder_confirm', function (e) {
			e.preventDefault();
			var el = $(this);
			closeAllPoppers();
			Spaces.api("chat.callModer", {
				CK: null,
				Call_moder: el.data('id')
			}, function (res) {
				$('html, body').scrollTop(0);
				if (res.code != 0) {
					Spaces.showApiError(res);
				} else {
					Spaces.showMsg(L('Жалоба на {name} отправлена.', { name: `<b>${el.data('name')}</b>` }),
						{hideTimeout: 15000});
				}
			});
		}).on('click', '.js-block_attaches, .js-reveal_attaches', function (e) {
			e.preventDefault();
			var el = $(this),
				id = el.data('id'),
				msg = $('#msg' + id),
				block_link = msg.find('.js-block_attaches'),
				unblock_link = msg.find('.js-reveal_attaches'),
				state = !!el.data('revert'),
				attaches = msg.find('.js-attaches_list'),
				attaches_block = msg.find('.js-attaches_block');
			
			var toggle_state = function (state) {
				attaches.toggleClass('hide', !state);
				attaches_block.toggleClass('hide', state);
				block_link.toggleClass('hide', !state);
				unblock_link.toggleClass('hide', state);
			};
			
			toggle_state(false);
			attaches_block.html(tpl.spinner(state ? L('Показываем вложения') : L('Скрываем вложения')));
			
			Spaces.api(state ? "chat.revealAttaches" : "chat.hideAttaches", {
				CK: null,
				Msg_id: id
			}, function (res) {
				closeAllPoppers();
				if (res.code != 0) {
					attaches_block.html(tpl.hideAttachesError({
						error:	Spaces.apiError(res),
						id:		id,
						state:	state
					}));
				} else {
					toggle_state(state);
					attaches_block.html(L('Вложения скрыты модератором.'));
				}
			}, {
				onError: function (err) {
					attaches_block.html(tpl.hideAttachesError({
						error:	err,
						id:		id,
						state:	state
					}));
				}
			});
		}).on('popper:beforeOpen', '[id^="chat_complaint_confirm_"]', function (e) {
			const menu = $(this);
			const message = menu.parents('.js-message');
			menu.html(tpl.confirmCompl({
				id: message.data('id'),
				name: message.data('author'),
			}));
		}).on('click', '#remove_recipient, #chat_reply_remove', function (e) {
			e.preventDefault();
			Chat.removeRecipient();
		}).on('click', '.js-quote', function (e) {
			e.preventDefault();
			// o_O
		}).on('click', '.js-lock_open, .js-lock_close', function (e) {
			e.preventDefault();
			Chat.switchAccess($(this).hasClass('js-lock_close'));
		});

		$('#main').on('focuswindow', function () {
			new_messages_cnt = 0;
		});

		if (Device.type == 'touch') {
			removeKeyboardOpenListener = useKeyboardOpen(() => {
				if (document.activeElement?.id != 'text')
					return;

				const formTop = document.getElementById('chat_msg_form').getBoundingClientRect().top;
				window.scrollBy({ top: formTop - window.visualViewport.offsetTop - 15, behavior: 'smooth' });
			});
		}

		$('#main').on('message:focus', '.js-message', function (e) {
			Chat.focusMessage(this);
		}).on('click', '.js-message_quote', function (e) {
			const message = document.getElementById(`msg${this.dataset.id}`);
			if (!message)
				return;
			e.preventDefault();
			message.scrollIntoView({ behavior: 'smooth', block: 'center' });
			Chat.focusMessage(message);
		});
		
		// Показ селектора реакций
		$('#main').on('popper:beforeOpen', '.js-chat_message_menu', function (e) {
			const message = $(this).parents('.js-message');
			const reactionsList = message.find('.js-reactions_list');
			if (!reactionsList.length || reactionsList.data('disabled'))
				return;

			const objectType = message.data('type');
			const objectId = message.data('id');

			const popperOpener = e.target.closest('.js-message');
			const popper = getPopperById(`reactions_selector_${objectType}_${objectId}`);
			popper.open({
				placement: "bottom-end",
				offsetTop: -39,
				offsetLeft: 6,
				group: `chat_message_menu_${objectId}`
			}, popperOpener);
		});

		// Обновление кол-ва поставленных реакций
		$('#main').on('reactions:updateCounter', '.js-message', function (e) {
			const message = $(this);
			const link = message.find('.js-chat_reactions_users_link');
			link.find('.js-text').html(plural(e.detail.count, {
				one: '# реакция',
				few: '# реакции',
				other: '# реакций'
			}));
			link.toggleClass('hide', e.detail.count == 0);
		});

		// Открытие меню комментария при закрытии селектора реакций
		$('#main').on('reactions:selectorCollapse', '.js-message', function () {
			const message = $(this);
			const popper = getPopperById(`chat_message_menu_${message.data('id')}`);
			popper.open();
		});

		// Список поставивших реакцию
		$('#main').action("reactions_list", function (e) {
			e.preventDefault();
			e.stopPropagation();

			const button = $(this);

			const objectType = button.data('type');
			const objectId = button.data('nid');

			const messageMenu = getPopperById(`chat_message_menu_${objectId}`);
			const usersListMenu = getPopperById(`reaction_users_${objectType}_${objectId}`);
			usersListMenu.open({}, messageMenu.opener());
		});

		$('#main').action('chat_message_copy', function (e) {
			e.preventDefault();
			const textElement = document.querySelector(`#msg${this.dataset.id} .js-message_text`);
			copyToClipboard(getPlainText(textElement));
			closeAllPoppers();
			showToast({
				text: L('Текст скопирован!'),
			});
		});

		$('#main').action('chat_minigames_action', async function (e) {
			e.preventDefault();

			const link = $(this);
			if (link.data('busy'))
				return;

			const toggleLoading = (flag) => {
				link.data('busy', flag);
				link.find('.js-ico').toggleClass('ico_spinner', flag);
			};

			toggleLoading(true);
			const response = await Spaces.asyncApi(link.data('method'), {
				...link.data('params'),
				CK: null,
			});
			toggleLoading(false);
			closeAllPoppers();

			if (response.code != 0) {
				showToast({
					severity: "error",
					text: Spaces.apiError(response),
				});
			}
		});

		this.initInviteForm();

		if (!messages_list.length)
			return;

		// Устанавливаем тип раздела, где сейчас находится юзер
		notifications.setPlace(chat_params.roomType, chat_params.roomId);

		// LP
		$('#main').on('submit', '#chat_msg_form', function (e) {
			e.preventDefault();
			var form = this;
			var data = {
				msg: form.msg.value,
				Rid: chat_params.roomId
			};
			if (form.To_user_id)
				data.To_user_id = form.To_user_id.value;
			if (form.Private)
				data.Private = form.Private.value;
			if (form.to)
				data.to = form.to.value;
			if (form.A_msg_id)
				data.A_msg_id = form.A_msg_id.value;
			data.atT = AttachSelector.getAttaches(form, true);
			self.sendMessage(data, function () {
				AttachSelector.resetAttaches(form);
				form.msg.value = "";
				form.msg.placeholder = L("Напишите сообщение");
				Chat.removeRecipient();
			});
		});

		self.setManualRefresh(!pushstream.avail());

		pushstream.on("message", "chat", function (data) {
			if (data.room_id != chat_params.roomId)
				return;

			if (data.act == pushstream.TYPES.CHAT_SEND_MESSAGE) {
				var mid = data.id || data.msg_id,
					duplicate = ge('#msg' + mid);

				const isLoading = messages_queue.ids.includes(mid) || messages_queue.loading.includes(mid);
				if (data.edit && !duplicate && !isLoading)
					return;

				if (!duplicate && !data.edit)
					++chat_params.allcnt;

				var pag = chat_params.allcnt < chat_params.maxcnt && chat_params.allcnt > 1 && chat_params.allcnt % chat_params.onpage == 1;

				var pgn = Spaces.view.pageNav.get();
				if (pgn.length && pgn.data('page') > 1 && !duplicate) {
					if (data.user_id != Spaces.params.nid) {
						++unread_messages_cnt;
						self.showUnreadNotify();
						if (pag)
							Chat.getMessages($.extend(self.getApiExtra(), {Op: 1}));
					}
				} else {
					self.getMessageDelayed({
						id: mid,
						pag: pag
					});
				}
			}
			if (data.act == pushstream.TYPES.CHAT_DELETE_MESSAGE) {
				--chat_params.allcnt;

				var msg = $('#msg' + data.id);
				if (msg.length > 0) {
					var pgn = Spaces.view.pageNav.get();
					if (pgn.length && pgn.data('page') > 1) {
						Chat.getMessages($.extend(self.getApiExtra(), {Op: 0}));
					} else if (msg.hasClass('js-bot_status')) {
						// Ответ чатла, пришедший следом, встанет на место статуса без сдвига ленты.
						setTimeout(() => msg.remove(), 1000);
					} else {
						msg.remove();
					}
				}

				self.cutMessages();
			}
		}).on('connect', 'chat', function (e) {
			if (!e.first)
				self.refreshMessages(true);
			self.setManualRefresh(false);
		}).on('disconnect', 'chat', function () {
			if (!pushstream.disabled()) {
				self.setManualRefresh(true);
				self.resetMsgQueue(true);
			}
		});

		missedMessagesTimer = setTimeout(() => self.loadMissedMessages(), MISSED_MESSAGES_DELAY);

		this.handleFocusedMessages();
	},
	handleFocusedMessages() {
		for (const message of messages_list.find('.js-message[data-focused="true"]'))
			this.focusMessage(message);
	},
	focusMessage(message) {
		if (!focusIntersectionObserver) {
			focusIntersectionObserver = new IntersectionObserver((entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting ) {
						entry.target.classList.add('message--seen');
						focusIntersectionObserver.unobserve(entry.target);
					}
				}
			});
		}
		message.classList.add('message--focused');
		message.classList.remove('message--seen');
		focusIntersectionObserver.observe(message);
	},
	initInviteForm() {
		const inviteForm = $('#chat_invite_form');
		if (!inviteForm.length)
			return;

		let selectedUsers = [];
		const userSelector = inviteForm.find('.js-groups_list');

		const toggleDisabled = (flag) => {
			const submitButton = inviteForm.find('button[data-action="chat_invite"]');
			submitButton.toggleClass('stnd-link_disabled disabled', flag);
			submitButton.prop('disabled', flag);
		};

		const toggleLoading = (flag) => {
			const submitButton = inviteForm.find('button[data-action="chat_invite"]');
			toggleDisabled(flag);
			submitButton.find('.js-ico').toggleClass('ico_spinner', flag);
		};

		const resetForm = () => {
			userSelector.find('.js-removable_remove').click();
		};

		userSelector.on('groupsSelector:change', function (_e, { selected }) {
			selectedUsers = selected.filter((s) => s.type == 'user').map((s) => s.value);
			toggleDisabled(!selectedUsers.length);
		});

		inviteForm.action('chat_invite', async function (e) {
			e.preventDefault();

			toggleLoading(true);
			const response = await Spaces.asyncApi("chat.invite", {
				FrIends: selectedUsers,
				Rid: chat_params.roomId,
				CK: null,
			});
			toggleLoading(false);

			if (response.code != 0) {
				Spaces.showApiError(response);
			} else {
				Spaces.showMsg(L('Приглашение отправлено'), { hideTimeout: 15000 });
				resetForm();
			}

			// Закрываем форму
			inviteForm.parents('.replace_widget_wrapper').find('.js-replace_link').click();
		});

	},
	getApiExtra: function (url) {
		return {
			P: $('.pgn').data('page') || 1,
			Rid: chat_params.roomId,
			Link_id: Spaces.params.link_id
		};
	},
	destroy: function () {
		var self = this;
		
		clearTimeout(missedMessagesTimer);
		self.setManualRefresh(false);
		pushstream.off("*", "chat");
		chat_params = messages_list = null;
		if (notifications)
			notifications.setNotifFilter(false);
		
		if (last_refresh) {
			Spaces.cancelApi(last_refresh.req);
			last_refresh = null;
		}

		self.resetMsgQueue(true);
		Spaces.cancelApi(sendMessageRequest);

		if (focusIntersectionObserver) {
			focusIntersectionObserver.disconnect();
			focusIntersectionObserver = undefined;
		}

		if (removeKeyboardOpenListener) {
			removeKeyboardOpenListener();
			removeKeyboardOpenListener = undefined;
		}
	},
	getMessages: function (data, callback, opts) {
		var self = this;
		
		if (last_refresh.req)
			Spaces.cancelApi(last_refresh.req);
		
		last_refresh.req = Spaces.api("chat.getMessages", data, function (res) {
			last_refresh.req = null;
			last_refresh.time = Date.now();
			if (res.code == 0) {
				if (res.widgets) {
					var html = res.widgets.join('');
					messages_list.empty();
					messages_list.html(html);
					messages_list.removeClass('hide');
					self.cutMessages();
					
					require.loaded(import.meta.id("./widgets/video"), ({VideoPlayer}) => {
						VideoPlayer.destroyDetached();
					});
				}
				Spaces.view.pageNav.replace(res.pagination || '');
				chat_params.onpage = res.msgOnPage;
				
				unread_messages_cnt = 0;
				self.showUnreadNotify();
				self.resetMsgQueue();
			} else {
				Spaces.showApiError(res);
			}
			callback && callback();
		}, {
			onError: function () {
				last_refresh.req = null;
				last_refresh.time = Date.now();
			}
		});
	},
	loadMissedMessages() {
		const params = this.getApiExtra();
		if (params.P > 1 || last_refresh.req)
			return;

		last_refresh.req = Spaces.api("chat.getMessages", { ...params, Last_id: chat_params.lastid || 0 }, (res) => {
			last_refresh.req = null;
			if (res.code != 0) {
				console.error("[loadMissedMessages] " + Spaces.apiError(res));
				return;
			}

			const queuedIds = [...messages_queue.ids, ...messages_queue.loading].map(Number);
			const missedIds = Object.keys(res.widgets).filter((id) => !ge('#msg' + id) && !queuedIds.includes(+id));
			if (!missedIds.length)
				return;

			for (const id of missedIds)
				this.showMessage(id, res.widgets[id]);
			chat_params.allcnt += missedIds.length;
			this.cutMessages();
			Spaces.view.pageNav.replace(res.pagination || '');
		}, {
			onError: () => {
				last_refresh.req = null;
			}
		});
	},
	sendMessage: function (data, callback) {
		var self = this;
		
		if (!$.trim(data.msg).length && (!data.atT || !data.atT.length))
			return;
		
		var btn = $('#mainSubmitForm'),
			textarea = $('#text');
		var toggle_form_lock = function (flag) {
			if (flag) {
				textarea.attr("disabled", "disabled");
				// l10n context="message-send-status"
				btn.attr("disabled", "disabled").css("opacity", "0.5").val(L("Отправка"));
			} else {
				textarea.removeAttr("disabled");
				// l10n context="message-compose-action"
				btn.css("opacity", "").removeAttr('disabled').val(L("Написать"));
			}
		};
		
		toggle_form_lock(true);
		if (AttachSelector.isBusy()) {
			AttachSelector.onDone(function () {
				toggle_form_lock(false);
				btn.click();
			});
			return;
		}
		
		Spaces.view.setInputError(textarea, false);

		var captcha_code = $('input[name="captcha_code"]');
		if (captcha_code.length)
			data.captcha_code = captcha_code.val();
		
		var att_sel = AttachSelector.instance(textarea);
		data.msg = att_sel.stripUrls(data.msg);
		
		data.CK = null;
		sendMessageRequest = Spaces.api("chat.sendMessage", data, function (res) {
			toggle_form_lock(false);
			$('#chat_captcha').addClass('hide').empty();
			if (res.code == 0) {
				var pgn = Spaces.view.pageNav.get();
				if (pgn.length && pgn.data('page') > 1) {
					Chat.getMessages($.extend(self.getApiExtra(), {Op: 0}));
				} else {
					self.showMessage(res.id, res.message);
				}
				textarea.val('').trigger('change');
			} else if (res.code == Codes.COMMON.ERR_NEED_CAPTCHA || res.code == Codes.COMMON.ERR_WRONG_CAPTCHA_CODE) {
				$('#chat_captcha').removeClass('hide').html(tpl.captcha({
					url: res.captcha_url,
					error: res.code == Codes.COMMON.ERR_WRONG_CAPTCHA_CODE ? Spaces.apiError(res) : ''
				}));
			} else if (res.code == Codes.COMMON.ERR_OFTEN_OPERATION) {
				Spaces.view.setInputError(textarea, L("Слишком часто отправляете сообщения. Подождите минутку."));
				return;
			} else {
				Spaces.view.setInputError(textarea, Spaces.apiError(res));
				return;
			}
			self.refreshMessages(true);
			callback && callback(res);
		}, {
			disableCaptcha: true,
			onError: function (err) {
				Spaces.view.setInputError(textarea, err);
				toggle_form_lock(false);
			}
		});
	},
	showMessage: function (mid, message) {
		const old = $('#msg' + mid);
		const replaced = old.length ? old : findBotStatusMessage(message);
		if (replaced.length) {
			replaced.after(message);
			replaced.remove();
		} else {
			const chatMessages = messages_list.children();
			const isFormVisible = isFullyVisibleOnScreen(document.querySelector('#chat_msg_form'));
			const isLastMessageVisible = (chatMessages.length > 0 && isFullyVisibleOnScreen(chatMessages[chatMessages.length - 1]));

			// Пытаемся сделать интерфейс чатов из 90-х (или 70-х???) чуточку лучше (или нет...)
			// Суть автоскролла - компенсировать шифт вызванный добавлением нового сообщения в список
			// Логика:
			// - Если форма отправки видима на экране - сразу видим все новые сообщения перед собой, скролл НЕ ТРОГАЕМ
			// - Если проскроллили чутка вниз и форму больше не видим - врубаем автоскролл, чтобы можно было успеть прочитать сообщение собеседника
			// - Если открыли меню сообщения 0 врубаем автоскролл, чтобы сообщение на котором открыта менюшка не убежало за экран
			const useAutoScroll = (
				(!isFormVisible && !isLastMessageVisible) ||
				hasOpenPoppers(messages_list[0])
			);

			const prevScroll = window.scrollY;
			const prevMessagesHeight = messages_list[0].getBoundingClientRect().height;
			messages_list.removeClass('hide');
			const olderMessage = chatMessages.get().find((el) => +el.id.replace('msg', '') < mid);
			if (olderMessage) {
				$(olderMessage).before(message);
			} else {
				messages_list.append(message);
			}

			if (useAutoScroll) {
				const newMessagesHeight = messages_list[0].getBoundingClientRect().height;
				const insertedMessageHeight = Math.round(newMessagesHeight - prevMessagesHeight);
				window.scrollTo({ top: prevScroll + insertedMessageHeight });
			}
		}

		$('#no_messages_notify').remove();
		
		require.loaded(import.meta.id("./widgets/video"), ({VideoPlayer}) => {
			VideoPlayer.destroyDetached();
		});
		
		return !old.length;
	},
	
	// Очередь сообщений
	getMessageDelayed: function (data) {
		messages_queue.ids.push(data.id);
		addLoadingObject(data.id);
		
		if (data.pag)
			messages_queue.pag = true;
		
		this.loadQueuedMessages();
	},
	loadQueuedMessages: function () {
		var self = this;
		if (!messages_queue.request && messages_queue.ids.length > 0) {
			// Получаем текущую очередь сообщений
			var messages = messages_queue.ids;
			var pag = messages_queue.pag;
			messages.sort(function (a, b) {
				return a - b;
			});
			self.resetMsgQueue();
			messages_queue.loading = messages;
			
			// console.log("=> chat.getMessages(" + messages.join(", ") + ")" + (pag ? " ... with pagination" : ""));
			
			messages_queue.request = Spaces.api("chat.getMessages", $.extend(self.getApiExtra(), {
				IdS: messages,
				Op: pag
			}), function (res) {
				messages_queue.request = false;
				messages_queue.loading = [];
				if (res.code == 0) {
					var cnt = 0;
					for (var i = 0; i < messages.length; ++i) {
						var mid = messages[i];
						if (self.showMessage(mid, res.widgets[mid]) && !notifications.isWindowActive())
							++cnt;
					}
					self.cutMessages();
					finishLoadingObjects(messages);
					
					if (cnt) {
						new_messages_cnt += cnt;
						notifications.showNewEvent(tpl.title(new_messages_cnt), { oneTab: true, type: EVENT_TYPE.CHAT });
					} else if (notifications.isWindowActive()) {
						new_messages_cnt = 0;
					}
					
					// Обновляем пагинацию
					if (pag)
						Spaces.view.pageNav.replace(res.pagination || '');
					
					self.loadQueuedMessages();
				} else {
					console.error("[getMessageDelayed] " + Spaces.apiError(res))
					// Обновим сразу все сообщения при ошибке
					finishLoadingObjects(messages.concat(messages_queue.ids));
					self.resetMsgQueue(true);
					Chat.getMessages($.extend(self.getApiExtra(), {Op: 0}));
				}
			}, {
				retry: 10,
				onError: function (err) {
					console.error("[getMessageDelayed] " + err);
					// Обновим сразу все сообщения при ошибке
					finishLoadingObjects(messages.concat(messages_queue.ids));
					self.resetMsgQueue(true);
					Chat.getMessages($.extend(self.getApiExtra(), {Op: 0}));
				}
			});
		}
	},
	
    resetMsgQueue: function (stop) {
		if (stop && messages_queue.request)
			Spaces.cancelApi(messages_queue.request);
		messages_queue.pag = false;
		messages_queue.request = false;
		messages_queue.ids = [];
		messages_queue.loading = [];
	},
	refreshMessages: function (force) {
		var self = this;
		if (last_refresh.interval && messages_list.length > 0) {
			if (!last_refresh.req && (force || (Date.now() - last_refresh.time >= CHAT_REFRESH_INTERVAL))) {
				// refresh messages
				if (self.getApiExtra().P == 1)
					Chat.getMessages($.extend(self.getApiExtra(), {Op: 0}));
			}
		}
	},
	setManualRefresh: function (flag) {
		var self = this;
		if (!flag == !last_refresh.interval)
			return;
		if (last_refresh.interval) {
			clearInterval(last_refresh.interval);
			last_refresh.interval = null;
		}
		if (flag) {
			last_refresh.interval = setInterval(function () {
				self.refreshMessages();
			}, CHAT_REFRESH_INTERVAL / 4);
			last_refresh.time = Date.now();
		}
	},
	cutMessages: function () {
		var messages;
		while (true) {
			messages = messages_list.children();
			if (!messages.length || messages.length <= chat_params.onpage)
				break;
			// Не удаляем сообщение, если на нём открыто меню (костыль)
			if (hasOpenPoppers(messages[messages.length - 1]))
				break;
			$(messages[messages.length - 1]).remove();
		}
		$('#no_messages_notify').toggle(!messages.length);
	},
	addRecipient: function (name, user_id, is_private, znayko, msg_id) {
		Chat.removeRecipient();
		var form = $('#chat_msg_form');
		if (!znayko) {
			Spaces.tools.formHidden(form, 'to', name);
			Spaces.tools.formHidden(form, 'A_msg_id', msg_id);
			Spaces.tools.formHidden(form, 'To_user_id', user_id);
		}
		Chat.switchAccess(is_private);
		if (znayko) {
			$('#recipient').append(tpl.recipient({name: name}));
			return;
		}
		if (msg_id)
			Chat.showReply(msg_id);
	},
	showReply: function (msg_id) {
		const reply = $('#chat_reply_message');
		if (reply.data('msgId') == msg_id) {
			reply.removeClass('hide');
			$('#text').focus();
			return;
		}
		Spaces.api("chat.getReplyMessage", { Msg_id: msg_id }, (res) => {
			if (ge('#chat_msg_form').elements.A_msg_id.value != msg_id)
				return;
			if (res.code == 0)
				reply.data('msgId', msg_id).html(tpl.reply({ message: res.message })).removeClass('hide');
			$('#text').focus();
		});
	},
	removeRecipient: function () {
		var form = $('#chat_msg_form');
		form.find('.js-lock_open, .js-lock_close').hide();
		form.find('.js-textarea_wrapper')
			.removeClass(classes.inputWrapPersonal)
			.removeClass(classes.inputWrapPrivate)
		Spaces.tools.formHidden(form, 'to', "");
		Spaces.tools.formHidden(form, 'To_user_id', 0);
		Spaces.tools.formHidden(form, 'A_msg_id', 0);
		Spaces.tools.formHidden(form, 'Private', 0);
		$('#recipient').empty();
		$('#chat_reply_message').addClass('hide');
	},
	switchAccess: function (is_private) {
		is_private = !!is_private;
		
		var form = $('#chat_msg_form'),
			private_switch = form.find('#js-private_toggle');
		if (private_switch.length) {
			private_switch.find('option').each(function () {
				var opt = $(this);
				if (opt.val() == 0) {
					if (!is_private)
						private_switch.val(opt.val());
				} else {
					if (is_private)
						private_switch.val(opt.val());
				}
			});
		} else {
			Spaces.tools.formHidden(form, 'Private', is_private ? 1 : 0);
		}
		
		form.find('.js-lock_close').toggle(!is_private);
		form.find('.js-lock_open').toggle(is_private);
		
		form.find('.js-textarea_wrapper')
			.toggleClass(classes.inputWrapPersonal, !is_private)
			.toggleClass(classes.inputWrapPrivate, is_private);
	},
	showUnreadNotify: function () {
		var self = this;
		$('#chat_unread_notify').toggleClass('hide', !unread_messages_cnt);
		$('#chat_unread_notify_link').text(tpl.title(unread_messages_cnt));
	}
};

function getPlainText(element) {
	const copy = element.cloneNode(true);
	copy.querySelectorAll('script').forEach((script) => {
		script.remove();
	});
	copy.querySelectorAll('img[alt]').forEach((img) => {
		img.replaceWith(img.alt);
	});
	copy.querySelectorAll('br').forEach((br) => {
		br.replaceWith('\n');
	});
	return copy.textContent.trim();
}

function findBotStatusMessage(message) {
	const author = $($.parseHTML(message)).filter('.js-message').data('author');
	return messages_list.children(`.js-bot_status[data-author="${author}"]`).first();
}

module.on("componentpage", function () {
	Chat.init();
});
