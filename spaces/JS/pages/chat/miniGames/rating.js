import module from "module";
import { L } from "../../../core/l10n";
import Device from "../../../device";

module.on("componentpage", () => {
	$('#main').on('popper:beforeOpen', '.js-chat_message_menu', function () {
		const ratingElement = this.querySelector('[data-action="mini_games_profile_open"]');
		if (ratingElement)
			loadMiniGamesRating(ratingElement);
	});

	const userRatingElement = document.querySelector('#mini_games_user_rating [data-action="mini_games_profile_open"]');
	if (userRatingElement)
		loadMiniGamesRating(userRatingElement);
});

async function loadMiniGamesRating(ratingElement) {
	if (ratingElement.dataset.busy)
		return;
	ratingElement.dataset.busy = true;
	const ratingText = ratingElement.querySelector('.js-text');

	const miniGamesWidget = document.getElementById('mini_games_dialog') ??
		document.getElementById('mini_games_dialog_template');
	const url = ratingElement.dataset.ratingUrl + ratingElement.dataset.userId;
	let rating;
	try {
		const response = await fetch(url, {
			headers: {
				Authorization: `Bearer ${miniGamesWidget.dataset.token}`,
			},
		});
		if (response.status === 404) {
			rating = 0;
		} else {
			if (!response.ok)
				throw new Error(`Mini Games rating request failed: ${response.status}`);
			rating = (await response.json()).rating;
		}
	} catch (e) {
		rating = '?';
	} finally {
		delete ratingElement.dataset.busy;
	}

	ratingText.textContent = Device.type == 'touch' && ratingElement.closest('#mini_games_user_rating') ?
		L('Мини-игры: {rating}', { rating }) :
		L('Рейтинг в Мини-играх: {rating}', { rating });
	ratingText.classList.remove('skeleton', 'skeleton--bordered');
}
