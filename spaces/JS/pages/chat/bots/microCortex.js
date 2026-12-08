import module from 'module';
import Spaces from '../../../spacesLib';

module.on('componentpage', () => {
	const requests = new Map();

	const getCortex = (el) => {
		const { roomId, botUserId } = el.dataset;
		const key = `${roomId}:${botUserId}`;
		if (!requests.has(key)) {
			const request = Spaces.asyncApi('chat.aiBots.mood', {
				Rid: roomId,
				Bot_user_id: botUserId,
			});
			request.then((response) => {
				if (response.code != 0)
					requests.delete(key);
			});
			requests.set(key, request);
		}
		return requests.get(key);
	};

	module.on('component', () => {
		for (const el of document.querySelectorAll('.js-bot_micro_cortex:not([data-inited])')) {
			el.dataset.inited = 'true';
			getCortex(el).then((response) => {
				if (response.code == 0 && response.cortex)
					el.insertAdjacentHTML('afterend', response.cortex.svg);
				el.remove();
			});
		}
	});

	return () => module.on('component', undefined);
});
