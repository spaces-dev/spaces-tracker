import module from 'module';
import { formatHumanDuration } from '../../../utils';

function updateTimer(element) {
	const seconds = Math.round(Date.now() / 1000 - element.dataset.startedAt);
	element.textContent = formatHumanDuration(Math.max(0, seconds));
}

module.on('componentpage', () => {
	const timers = new Set();
	let interval;

	const stopInterval = () => {
		clearInterval(interval);
		interval = undefined;
	};

	const updateTimers = () => {
		for (const element of timers) {
			if (element.isConnected) {
				updateTimer(element);
			} else {
				timers.delete(element);
			}
		}
		if (!timers.size)
			stopInterval();
	};

	module.on('component', () => {
		for (const element of document.querySelectorAll('.js-bot_status_timer:not([data-inited])')) {
			element.dataset.inited = 'true';
			updateTimer(element);
			timers.add(element);
		}
		if (timers.size && !interval)
			interval = setInterval(updateTimers, 1000);
	});

	return () => {
		stopInterval();
		module.on('component', undefined);
	};
});
