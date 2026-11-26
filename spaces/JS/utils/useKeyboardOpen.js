export function useKeyboardOpen(callback) {
	const viewport = window.visualViewport;
	let viewportWidth = viewport.width;
	let fullViewportHeight = viewport.height;
	let isKeyboardOpen = false;

	const handleResize = () => {
		if (viewport.width != viewportWidth) {
			viewportWidth = viewport.width;
			fullViewportHeight = viewport.height;
		}
		fullViewportHeight = Math.max(fullViewportHeight, viewport.height);

		const wasKeyboardOpen = isKeyboardOpen;
		const keyboardHeight = fullViewportHeight - viewport.height;
		isKeyboardOpen = keyboardHeight > 150;
		if (isKeyboardOpen && !wasKeyboardOpen)
			callback();
	};

	viewport.addEventListener('resize', handleResize);
	return () => viewport.removeEventListener('resize', handleResize);
}
