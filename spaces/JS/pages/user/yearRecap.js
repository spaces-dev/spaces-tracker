import require from 'require';
import module from 'module';
import $ from '../../jquery';
import pageLoader, { HistoryManager } from '../../ajaxify';
import { Spaces, Url } from '../../spacesLib';
import { L } from '../../core/l10n';
import { startDraggable, stopDraggable } from '../../core/touch/draggable';
import { getDialogById } from '../../widgets/dialog';
import { showToast } from '../../widgets/toaster';
import { openWithToken } from '../chat/miniGames/miniGamesDialog';

const DRAG_THRESHOLD = 40;
const BACK_ZONE = 1 / 3;

const tpl = {
	card({ name, widget }) {
		return `
			<div class="year-recap__card js-year_recap_card" data-card="${name}">
				${widget}
			</div>
		`;
	},
	progressItem() {
		return `<div class="year-recap__progress-item js-year_recap_progress"></div>`;
	},
};

// Страница «Поделиться» не принимает пользователя, поэтому в ссылку подставляем файл картинки.
async function shareSummary(button, e) {
	e.preventDefault();
	if (button.dataset.busy)
		return;

	const icon = button.querySelector('.js-ico');
	button.dataset.busy = '1';
	icon.classList.add('ico_spinner');
	try {
		const response = await Spaces.asyncApi('user.yearRecap.save', { CK: '::CK::' }, { requestId: 'year_recap' });
		if (!response)
			return;
		if (response.code != 0) {
			showToast({ severity: 'error', text: Spaces.apiError(response) });
			return;
		}
		const shareUrl = new Url(button.href);
		shareUrl.query.Ot = response.Type;
		shareUrl.query.Oid = response.Id;
		if (!pageLoader.loadPage({ url: shareUrl.url() }))
			location.href = shareUrl.url();
	} finally {
		delete button.dataset.busy;
		icon.classList.remove('ico_spinner');
	}
}

module.on('componentpage', () => {
	// на каждое нажатие сервер выпускает новый токен входа, с ним открываем мини-игры
	const openPresent = async (button, e) => {
		e.preventDefault();
		if (button.dataset.busy)
			return;
		button.dataset.busy = '1';
		try {
			const response = await Spaces.asyncApi('user.yearRecap.present', { CK: '::CK::' });
			if (!response)
				return;
			if (response.code != 0) {
				showToast({ severity: 'error', text: Spaces.apiError(response) });
				return;
			}
			await openWithToken(response.token, button);
		} finally {
			delete button.dataset.busy;
		}
	};

	const dialogElement = document.getElementById('year_recap_dialog');
	// на мобильной странице диалога нет: остаются клики по кнопкам карточки
	if (!dialogElement) {
		$('body')
			.action('year_recap_get_present', function (e) {
				openPresent(this, e);
			}, '.year_recap')
			.action('year_recap_share', function (e) {
				shareSummary(this, e);
			}, '.year_recap');
		return () => {
			$('body').off('.year_recap');
		};
	}

	const dialog = getDialogById('year_recap_dialog');
	const isPip = !!dialogElement.dataset.pip;
	const scroller = dialogElement.querySelector('.js-year_recap_cards');
	let currentCard = '';
	let dragStartIndex;
	let dragStartScroll;

	const getCards = () => [...scroller.querySelectorAll('.js-year_recap_card')];

	const cardAt = (lastCard) => {
		const cards = getCards();
		// NULL значит, что карточку ещё не запоминали
		if (lastCard == null)
			return '';
		const index = Number(lastCard);
		if (!Number.isInteger(index) || index < 0 || index >= cards.length)
			return '';
		return cards[index].dataset.card;
	};

	// сервер запоминает индекс карточки, чтобы после ухода открыть итоги с того же места
	const saveLastCard = (cardName) => {
		const index = getCards().findIndex((card) => card.dataset.card === cardName);
		if (index >= 0)
			Spaces.asyncApi('user.yearRecap.card', { Card: index, CK: '::CK::' });
	};

	const getCurrentIndex = () => Math.max(getCards().findIndex((card) => card.dataset.card === currentCard), 0);

	const updateControls = () => {
		const index = getCurrentIndex();
		const total = getCards().length;
		$(dialogElement).find('.js-year_recap_progress').each((i, el) => {
			el.classList.toggle('year-recap__progress-item--active', i <= index);
		});
		$('#year_recap_prev').toggleClass('hide', index === 0);
		$('#year_recap_next').toggleClass('hide', index === total - 1);
		$(dialogElement).find('.js-year_recap_position').text(`${index + 1} / ${total}`);
	};

	const restoreScroll = () => {
		scroller.scrollLeft = getCurrentIndex() * scroller.clientWidth;
	};

	const scrollToCard = (index) => {
		scroller.scrollTo({ left: index * scroller.clientWidth, behavior: 'smooth' });
	};

	const loadCards = async () => {
		const response = await Spaces.asyncApi('user.yearRecap.get', {}, { requestId: 'year_recap' });
		if (!response)
			return;

		if (response.code != 0) {
			showToast({ severity: 'error', text: Spaces.apiError(response) });
			dialog.close();
			return;
		}

		const { cards, level, last_card: lastCard } = response.recap;
		dialogElement.classList.toggle('year-recap--gold', level > 0);
		scroller.innerHTML = cards.map(tpl.card).join('');
		$(dialogElement).find('.js-year_recap_progress_list').html(cards.map(tpl.progressItem).join(''));
		require.component(import.meta.id('../../core/lazy-load'));
		if (!currentCard)
			currentCard = cardAt(lastCard);
		updateControls();
		restoreScroll();
		saveLastCard(getCards()[getCurrentIndex()]?.dataset.card);
	};

	const handleKeydown = (e) => {
		if (e.key === 'ArrowLeft') {
			scrollToCard(getCurrentIndex() - 1);
		} else if (e.key === 'ArrowRight') {
			scrollToCard(getCurrentIndex() + 1);
		}
	};

	$(dialogElement)
		.on('dialog:afterOpen', () => {
			$(window).on('keydown.year_recap', handleKeydown);

			const curl = new Url(location.href);
			curl.query.Fyrw = 1;
			HistoryManager.replaceState(HistoryManager.state, document.title, curl.url());
			if (!isPip)
				pageLoader.setJSC('year_recap', currentCard);

			if (getCards().length) {
				if (!currentCard)
					currentCard = cardAt(dialogElement.dataset.lastCard);
				updateControls();
				restoreScroll();
				saveLastCard(getCards()[getCurrentIndex()]?.dataset.card);
			} else {
				loadCards();
			}
		})
		.on('dialog:beforeClose', (e) => {
			// под диалогом пустая страница, pip-окно закрывает кнопка приложения
			if (isPip)
				e.preventDefault();
		})
		.on('dialog:afterClose', () => {
			$(window).off('.year_recap');
			Spaces.cancelApi('year_recap');
			if (pageLoader.isJSC() === 'year_recap')
				history.back();
		})
		.on('click', '#year_recap_prev', () => scrollToCard(getCurrentIndex() - 1))
		.on('click', '#year_recap_next', () => scrollToCard(getCurrentIndex() + 1))
		.on('click', '.js-year_recap_progress', (e) => scrollToCard($(e.currentTarget).index()))
		.on('click', '.js-year_recap_card', (e) => {
			if (e.isDefaultPrevented() || e.target.closest('a'))
				return;
			const rect = scroller.getBoundingClientRect();
			const isBack = e.clientX - rect.left < rect.width * BACK_ZONE;
			scrollToCard(getCurrentIndex() + (isBack ? -1 : 1));
		})
		.action('year_recap_share', function (e) {
			shareSummary(this, e);
		})
		.action('year_recap_get_present', function (e) {
			openPresent(this, e);
		});

	scroller.addEventListener('scroll', () => {
		const card = getCards()[Math.round(scroller.scrollLeft / scroller.clientWidth)];
		if (!dialog.isOpen() || !card || card.dataset.card === currentCard)
			return;
		currentCard = card.dataset.card;
		updateControls();
		if (!isPip)
			pageLoader.setJSC('year_recap', currentCard, true);
		saveLastCard(currentCard);
	}, { passive: true });

	// Если вернуть scroll-snap в onDragEnd, браузер выровняет карточку рывком, без анимации.
	scroller.addEventListener('wheel', () => {
		scroller.classList.remove('year-recap__cards--mouse-drag');
	}, { passive: true });

	startDraggable(scroller, {
		onBeforeDragStart: ({ target }) => !target.closest('a'),
		onDragStart(e) {
			dragStartIndex = getCurrentIndex();
			dragStartScroll = scroller.scrollLeft;
			scroller.classList.toggle('year-recap__cards--mouse-drag', !e.trueTouch);
		},
		onDragMove(e) {
			if (!e.trueTouch)
				scroller.scrollLeft = dragStartScroll - e.dX;
		},
		onDragEnd(e) {
			if (e.trueTouch || !e.moved)
				return;
			const step = Math.abs(e.dX) < DRAG_THRESHOLD ? 0 : -Math.sign(e.dX);
			scrollToCard(dragStartIndex + step);
		},
	});

	const resizeObserver = new ResizeObserver(restoreScroll);
	resizeObserver.observe(scroller);

	pageLoader.on('requestend', 'year_recap', () => {
		if (pageLoader.isJSC() !== 'year_recap')
			dialog.close();
	}, { persistOnRequest: true });
	pageLoader.onJSC('year_recap', (cardName) => {
		if (dialog.isOpen())
			return;
		currentCard = cardName || currentCard;
		pageLoader.setJSC(false);
		dialog.open();
	}, { persistOnRequest: true });

	// из письма и из пуша карточки открываем сразу: иначе на десктопе остаётся лишний клик по плашке
	if (dialogElement.dataset.autoOpen && pageLoader.isJSC() !== 'year_recap' && !dialog.isOpen())
		dialog.open({}, dialogElement);

	return () => {
		Spaces.cancelApi('year_recap');
		$(window).off('.year_recap');
		resizeObserver.disconnect();
		stopDraggable(scroller);
		$(dialogElement).off();
		dialog.destroy();
	};
});
