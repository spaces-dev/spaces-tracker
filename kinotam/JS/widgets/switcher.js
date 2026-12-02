import $ from '../jquery';
import { Spaces } from '../spacesLib';

$('body').on('input clearSearchForm', '.js-switcher_search .js-search__input', function () {
	filterItems(this);
});

function filterItems(input) {
	const container = input.closest('.js-switcher_search');
	const query = input.value.trim().toLowerCase();
	let found = 0;

	for (const item of container.querySelectorAll('.js-switcher_item')) {
		const isVisible = item.textContent.toLowerCase().includes(query);
		item.classList.toggle('hide', !isVisible);
		if (isVisible)
			found++;
	}

	const notFound = container.querySelector('.js-switcher_not_found');
	if (notFound)
		notFound.classList.toggle('hide', found > 0);
}

$('body').on('click', '.js-popper_open', function () {
	const popper = document.getElementById(this.dataset.popperId);
	if (!popper)
		return;

	const scroll = popper.querySelector('.popper-dropdown__scroll');
	if (scroll)
		scroll.scrollTop = 0;

	if (!popper.classList.contains('js-switcher_lazy'))
		return;

	loadSwitcher(popper);
});

$('body').on('click', '.js-switcher_item[data-action="api"]', function (e) {
	e.preventDefault();

	const link = $(this);
	const data = link.data();
	if (!data.method || data.busy)
		return;

	link.data('busy', 1);
	Spaces.api(data.method, data.params || {}, function (res) {
		if (res.code != 0) {
			link.data('busy', 0);
			Spaces.showApiError(res);
			return;
		}

		if (data.reload)
			location.reload();
	}, {
		onError: function (err) {
			link.data('busy', 0);
			Spaces.showError(err);
		}
	});
});

function loadSwitcher(popper) {
	if (popper.dataset.loaded || popper.dataset.loading)
		return;

	popper.dataset.loading = '1';
	Spaces.api(popper.dataset.method, {Mode: popper.dataset.switcherMode}, function (res) {
		delete popper.dataset.loading;
		if (res.code != 0) {
			Spaces.showApiError(res);
			return;
		}

		popper.dataset.loaded = '1';
		const box = popper.querySelector('.js-switcher_items');
		if (box)
			box.innerHTML = (res.items || []).join('');

		const input = popper.querySelector('.js-search__input');
		if (input && input.value)
			filterItems(input);
	}, {
		onError: function (err) {
			delete popper.dataset.loading;
			Spaces.showError(err);
		}
	});
}
