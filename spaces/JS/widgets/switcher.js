import pageLoader from '../ajaxify';
import $ from '../jquery';
import { Spaces } from '../spacesLib';

$('body').on('input clearSearchForm', '.js-switcher_menu .js-search__input', function () {
	filterItems(this);
});

function filterItems(input) {
	const container = input.closest('.js-switcher_menu');
	const query = input.value.trim().toLowerCase();
	let found = 0;

	for (const item of container.querySelectorAll('.js-switcher_item')) {
		const isVisible = item.textContent.toLowerCase().includes(query);
		item.classList.toggle('hide', !isVisible);
		if (isVisible)
			found++;
	}

	container.querySelector('.js-switcher_not_found').classList.toggle('hide', found > 0);
}

$('body').on('popper:afterOpen', '.js-switcher_menu', function () {
	const items = this.querySelector('.js-switcher_items');
	items.scrollTop = 0;
	if (this.dataset.method)
		loadItems(this, items);
});

$('body').action('switcher_api_select', function (e) {
	e.preventDefault();

	const link = $(this);
	const data = link.data();
	if (data.busy)
		return;

	link.data('busy', 1);
	Spaces.api(data.method, data.params, (res) => {
		if (res.code != 0) {
			link.data('busy', 0);
			Spaces.showApiError(res);
			return;
		}

		pageLoader.reload();
	}, {
		onError: (err) => {
			link.data('busy', 0);
			Spaces.showError(err);
		}
	});
});

function loadItems(popper, items) {
	if (popper.dataset.loaded)
		return;

	const spinner = popper.querySelector('.js-switcher_spinner');
	spinner.classList.remove('hide');

	popper.dataset.loaded = '1';
	Spaces.api(popper.dataset.method, { mode: popper.dataset.mode }, (res) => {
		if (res.code != 0) {
			delete popper.dataset.loaded;
			spinner.classList.add('hide');
			Spaces.showApiError(res);
			return;
		}

		spinner.remove();
		items.insertAdjacentHTML('afterbegin', res.items.join(''));

		const input = popper.querySelector('.js-search__input');
		if (input?.value)
			filterItems(input);
	}, {
		onError: (err) => {
			delete popper.dataset.loaded;
			spinner.classList.add('hide');
			Spaces.showError(err);
		}
	});
}
