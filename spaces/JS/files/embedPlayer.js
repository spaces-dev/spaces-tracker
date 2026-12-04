import module from 'module';
import { reachGoal } from '../metrics/track';

module.on('componentpage', () => {
	const container = document.getElementById('embed_player_unavailable');
	if (!container)
		return;

	let isClicked = false;

	reachGoal('player_unavailable_show');

	container.addEventListener('click', (e) => {
		const link = e.target.closest('a');
		if (!link)
			return;
		if (isClicked)
			return;

		isClicked = true;
		const video = link.closest('.js-unavailable_video');
		if (video) {
			reachGoal('player_unavailable_click_thumb');
			reachGoal(`player_unavailable_click_thumb_${video.dataset.source}`);
		} else {
			reachGoal('player_unavailable_click_button');
		}
	});
});
