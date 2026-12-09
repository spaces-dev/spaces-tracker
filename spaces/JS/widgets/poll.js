import module from 'module';
import $ from '../jquery';
import { Spaces, Url } from '../spacesLib';
import { showToast } from './toaster';

module.on('componentpage', () => {
	$('#main').on('submit', '.js-poll_form', async function (e) {
		e.preventDefault();
		const form = this;
		const submit = form.querySelector('[type="submit"]');
		submit.disabled = true;
		const response = await Spaces.asyncApi('polls.vote', Url.serializeForm(form));
		if (response.code != 0) {
			submit.disabled = false;
			showToast({
				severity: 'error',
				text: Spaces.apiError(response),
			});
			return;
		}
		$(form.closest('.js-poll')).replaceWith(response.widget);
	});
});
