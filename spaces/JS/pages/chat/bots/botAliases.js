import module from 'module';
import $ from '../../../jquery';
import Spaces from '../../../spacesLib';
import { L } from '../../../core/l10n';
import { runBotRequest, setLinkLoading, showActionError } from './action';

function getAliasFields() {
	return [...document.querySelectorAll('#bot_aliases [name^="alias_"]')];
}

function getSaveErrorField(fields, errorCode) {
	if (errorCode == 'bot_alias_duplicate') {
		const values = new Set();
		const duplicateField = fields.find((field) => {
			const value = field.value.trim().toLowerCase();
			if (!value)
				return false;
			if (values.has(value))
				return true;

			values.add(value);
			return false;
		});
		if (duplicateField)
			return duplicateField;
	}

	const changedFields = fields.filter((field) => field.value.trim() && field.value != field.defaultValue);
	return changedFields.length == 1 ? changedFields[0] : undefined;
}

async function runAliasesTool(link, method, params) {
	if ($(link).data('busy'))
		return undefined;

	const block = document.getElementById('bot_aliases');
	getAliasFields().forEach((field) => Spaces.view.setInputError($(field), false));
	setLinkLoading(link, true);
	const response = await runBotRequest(method, {
		Bot_id: link.dataset.botId,
		revision: block.dataset.revision,
		...params,
	});
	setLinkLoading(link, false);
	if (!response.error)
		block.dataset.revision = response.result.revision;
	return response;
}

module.on('componentpage', () => {
	$('#main')
		.action('ai_bot_aliases_suggest', async function (e) {
			e.preventDefault();
			const response = await runAliasesTool(this, 'chat.aiBots.suggestBotAliases', {});
			if (!response)
				return;

			const fields = getAliasFields();
			const emptyFields = fields.filter((field) => !field.value.trim());
			const errorField = emptyFields[0] || fields[0];
			if (response.error) {
				Spaces.view.setInputError($(errorField), response.error);
				return;
			}

			const values = fields.map((field) => field.value.trim());
			const suggestions = response.result.suggestions.filter((name) => !values.includes(name));
			if (!suggestions.length) {
				Spaces.view.setInputError($(errorField), L('Подходящих новых прозвищ не нашлось.'));
				return;
			}
			if (!emptyFields.length) {
				Spaces.view.setInputError($(fields[fields.length - 1]), L('Освободите поле, чтобы подставить предложенное прозвище.'));
				return;
			}
			emptyFields.forEach((field, i) => {
				if (suggestions[i])
					field.value = suggestions[i];
			});
		})
		.action('ai_bot_aliases_save', async function (e) {
			e.preventDefault();
			const fields = getAliasFields();
			const params = {};
			fields.forEach((field) => {
				params[field.name] = field.value;
			});
			const response = await runAliasesTool(this, 'chat.aiBots.setBotAliases', params);
			if (!response)
				return;

			if (response.error) {
				const errorField = getSaveErrorField(fields, response.result?.error);
				if (errorField) {
					Spaces.view.setInputError($(errorField), response.error);
				} else {
					showActionError(response.error);
				}
				return;
			}
			Spaces.redirect(this.dataset.viewUrl);
		});
});
