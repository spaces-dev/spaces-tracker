import $ from '../jquery';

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

	container.querySelector('.js-switcher_not_found').classList.toggle('hide', found > 0);
}
