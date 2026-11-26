import module from 'module';
import Spaces from '../spacesLib';
import { isVisibleOnScreen } from '../utils/dom';

const loadingObjects = new Map();
const viewedMentions = new Set();

module.on('componentpage', () => {
	let observer;

	const handleMentionRead = (beacon) => {
		const objectId = beacon.dataset.objectId;
		const objectType = beacon.dataset.objectType;
		viewedMentions.add(beacon.id);
		Spaces.asyncApi("user.mention.view", {
			CK: null,
			Ot: objectType,
			Oid: objectId,
		});
		observer.unobserve(beacon);
		beacon.remove();
	};

	observer = new IntersectionObserver((items) => {
		for (const item of items) {
			if (item.isIntersecting)
				handleMentionRead(item.target);
		}
	});

	module.on('component', () => {
		for (const beacon of document.querySelectorAll('.js-mention_beacon:not([data-inited])')) {
			observer.observe(beacon);
			beacon.dataset.inited = "true";
		}
	});

	return () => {
		observer.disconnect();
		observer = undefined;
		module.on('component', undefined);
	};
});

export function addLoadingObject(objectId) {
	if (loadingObjects.has(+objectId))
		return;
	let resolve;
	const promise = new Promise((resolvePromise) => {
		resolve = resolvePromise;
	});
	loadingObjects.set(+objectId, { promise, resolve });
}

export function finishLoadingObjects(objectIds) {
	for (const objectId of objectIds) {
		loadingObjects.get(+objectId)?.resolve();
		loadingObjects.delete(+objectId);
	}
}

export function waitForObject(objectId) {
	return loadingObjects.get(+objectId)?.promise ?? Promise.resolve();
}

export function getVisibleUnreadMentionsCount() {
	let count = 0;
	for (const beacon of document.querySelectorAll('.js-mention_beacon')) {
		if (isVisibleOnScreen(beacon))
			count++;
	}
	return count;
}

export function isMentionsVisible(objectType, objectId) {
	const beaconId = `mention_${objectType}_${objectId}`;
	if (viewedMentions.has(beaconId))
		return true;
	const beacon = document.getElementById(beaconId);
	return beacon && isVisibleOnScreen(beacon);
}
