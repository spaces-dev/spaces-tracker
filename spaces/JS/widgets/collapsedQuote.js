import module from 'module';
import $ from '../jquery';
import { L } from '../core/l10n';

function updateToggle(quote) {
	const toggle = quote.querySelector('.js-action_link[data-action="collapsed_quote_toggle"]');
	const isCollapsed = quote.classList.contains('quote--collapsed');
	toggle.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
	// l10n-set context="quote-action"
	toggle.setAttribute('aria-label', isCollapsed ? L('Развернуть цитату') : L('Свернуть цитату'));
	// l10n-reset
}

function getQuoteKey(quote) {
	const container = quote.closest('[id]');
	const quotes = [...container.querySelectorAll('.js-collapsed_quote')];
	return `${container.id}:${quotes.indexOf(quote)}`;
}

module.on('componentpage', () => {
	// Обновлённое сообщение приходит заново свёрнутым: раскрытые пользователем цитаты восстанавливаем.
	const expandedQuotes = new Set();

	const expand = (quote) => {
		quote.style.maxHeight = `${quote.scrollHeight}px`;
		quote.classList.remove('quote--collapsed');
		updateToggle(quote);
		expandedQuotes.add(getQuoteKey(quote));
	};

	const collapse = (quote) => {
		// Из max-height: none переход не анимируется, поэтому сначала фиксируем текущую высоту.
		quote.style.maxHeight = `${quote.scrollHeight}px`;
		void quote.offsetHeight;
		quote.style.maxHeight = '';
		quote.classList.add('quote--collapsed');
		updateToggle(quote);
		expandedQuotes.delete(getQuoteKey(quote));
	};

	$('#main').action('collapsed_quote_toggle', function (e) {
		e.preventDefault();
		const quote = this.closest('.js-collapsed_quote');
		if (quote.classList.contains('quote--collapsed')) {
			expand(quote);
		} else {
			collapse(quote);
		}
	}).on('click', '.js-collapsed_quote', function (e) {
		if (!this.classList.contains('quote--collapsed'))
			return;
		if (e.target.closest('a, .js-action_link'))
			return;
		expand(this);
	}).on('transitionend', '.js-collapsed_quote', function (e) {
		if (e.target != this)
			return;
		if (e.originalEvent.propertyName != 'max-height')
			return;
		if (this.classList.contains('quote--collapsed'))
			return;
		this.style.maxHeight = 'none';
	});

	module.on('component', () => {
		for (const quote of document.querySelectorAll('.js-collapsed_quote')) {
			if (!quote.classList.contains('quote--collapsed'))
				continue;
			if (!expandedQuotes.has(getQuoteKey(quote)))
				continue;
			quote.style.maxHeight = 'none';
			quote.classList.remove('quote--collapsed');
			updateToggle(quote);
		}
	});

	return () => module.on('component', undefined);
});
