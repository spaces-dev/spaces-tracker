import cookie from '../cookie';
import { Spaces } from '../spacesLib';

const overlay = document.querySelector('#age_confirm');
const dialog = document.querySelector('#age_confirm_dialog');
const syncTimer = setInterval(() => {
	if (cookie.get('age_confirm'))
		removeOverlay();
}, 5000);

function removeOverlay() {
	clearInterval(syncTimer);
	document.removeEventListener('keydown', keepFocusInDialog);
	document.body.classList.remove('root--no-scroll');
	overlay.remove();
}

function keepFocusInDialog(e) {
	if (e.key != 'Tab')
		return;

	const links = dialog.querySelectorAll('a[href]');
	const first = links[0];
	const last = links[links.length - 1];

	if (e.shiftKey) {
		if (document.activeElement != first && document.activeElement != dialog)
			return;

		e.preventDefault();
		last.focus();
		return;
	}

	if (document.activeElement != last)
		return;

	e.preventDefault();
	first.focus();
}

document.body.classList.add('root--no-scroll');
document.addEventListener('keydown', keepFocusInDialog);
dialog.focus({ preventScroll: true });

document.querySelector('#age_confirm_accept').addEventListener('click', (e) => {
	e.preventDefault();
	Spaces.api('common.confirmAge', { CK: null });
	removeOverlay();
});

document.querySelector('#age_confirm_decline').addEventListener('click', (e) => {
	if (history.length < 2)
		return;

	e.preventDefault();
	history.back();
});
