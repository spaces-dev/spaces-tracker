import module from 'module';
import $ from '../../../jquery';
import Spaces from '../../../spacesLib';
import { L } from '../../../core/l10n';
import { runBotRequest, setLinkLoading } from './action';

function getSkillParams(form) {
	const fields = form.elements;
	return {
		name: fields.name.value,
		instructions: fields.instructions.value,
		rules: fields.rules.value,
	};
}

function setFieldValue(field, value) {
	field.value = value;
	field.dispatchEvent(new Event('input', { bubbles: true }));
}

function checkSkillTexts(form, minInstructionsLength) {
	const fields = form.elements;
	Spaces.view.setInputError($(fields.name), false);
	Spaces.view.setInputError($(fields.instructions), false);
	if (!fields.name.value.trim()) {
		Spaces.view.setInputError($(fields.name), L('Сначала придумайте слэш-команду.'));
		return false;
	}
	if (fields.instructions.value.trim().length < minInstructionsLength) {
		Spaces.view.setInputError(
			$(fields.instructions),
			L('Добавьте в инструкцию хотя бы {count, plural, one {# символ} few {# символа} other {# символов}}.', {
				count: minInstructionsLength,
			})
		);
		return false;
	}
	return true;
}

async function runSkillTool(link, method, params, field) {
	if ($(link).data('busy'))
		return undefined;

	const form = document.getElementById('skill_form');
	Spaces.view.setInputError($(field), false);
	setLinkLoading(link, true);
	const { error, result } = await runBotRequest(method, {
		Bot_id: link.dataset.botId,
		...params,
	});
	setLinkLoading(link, false);
	if (error) {
		const isNameError = ['invalid_skill_name', 'reserved_name'].includes(result?.error);
		const errorField = isNameError ? form.elements.name : field;
		Spaces.view.setInputError($(errorField), error);
		return undefined;
	}
	return result;
}

module.on('componentpage', () => {
	$('#main')
		.action('ai_skill_draft', async function (e) {
			e.preventDefault();
			const form = this.closest('form');
			if (!checkSkillTexts(form, 10))
				return;

			const result = await runSkillTool(
				this,
				'chat.aiBots.draftSkill',
				getSkillParams(form),
				form.elements.instructions
			);
			if (!result)
				return;

			setFieldValue(form.elements.instructions, result.instructions);
			setFieldValue(form.elements.rules, result.rules);
			setFieldValue(form.elements.description, result.description.ru);
		})
		.action('ai_skill_describe', async function (e) {
			e.preventDefault();
			const form = this.closest('form');
			Spaces.view.setInputError($(form.elements.description), false);
			if (!checkSkillTexts(form, 10))
				return;

			const result = await runSkillTool(
				this,
				'chat.aiBots.describeSkill',
				getSkillParams(form),
				form.elements.description
			);
			if (!result)
				return;

			setFieldValue(form.elements.description, result.description.ru);
		})
		.action('ai_skill_test', async function (e) {
			e.preventDefault();
			const form = document.getElementById('skill_form');
			const input = document.querySelector('#skill_test [name="input"]');
			const fields = form.elements;
			Spaces.view.setInputError($(input), false);
			if (!checkSkillTexts(form, 1))
				return;

			const needsMessage = fields.Need_text.checked || fields.Need_reply.checked;
			if (needsMessage && !input.value.trim()) {
				Spaces.view.setInputError($(input), L('Напишите сообщение для проверки.'));
				return;
			}

			const result = await runSkillTool(this, 'chat.aiBots.testSkill', {
				...getSkillParams(form),
				output: fields.output.value,
				Need_reply: fields.Need_reply.checked ? 1 : 0,
				Need_text: fields.Need_text.checked ? 1 : 0,
				Need_picture: fields.Need_picture.checked ? 1 : 0,
				input: input.value,
			}, input);
			if (!result)
				return;

			const answer = document.getElementById('skill_test_answer');
			answer.textContent = result.blocked ? L('Проверка безопасности изменила или скрыла ответ.') : result.text;
			answer.classList.toggle('red', result.blocked);
			document.getElementById('skill_test_result').classList.remove('hide');
		})
		.action('ai_skill_icon', async function (e) {
			e.preventDefault();
			const result = await runSkillTool(this, 'chat.aiBots.redrawSkillIcon', {
				skill_id: this.dataset.skillId,
			}, this);
			if (!result)
				return;

			const icon = document.getElementById('skill_icon');
			icon.innerHTML = result.icon;
			icon.classList.remove('hide');
		});
});
