import module from 'module';
import $ from '../../jquery';
import * as pushstream from '../../core/lp';
import Spaces, { Url } from '../../spacesLib';
import { debounce } from '../../utils';
import { L, plural } from '../../core/l10n';

let pushstreamListeners = {};

function init() {
	pushstream.on('message', 'ai_photo_motion', (message) => {
		if (message.act == pushstream.TYPES.AI_PHOTO_MOTION) {
			console.log("[ai_photo_motion]", message);
			const handler = pushstreamListeners[message.id];
			handler && handler(message);
		}
	});

	for (const pendingTask of document.querySelectorAll('.js-photo_style_task[data-status="new"]'))
		initPendingTask(pendingTask);
	initForm();
}

function initPendingTask(pendingTask) {
	const genId = +pendingTask.dataset.genId;

	const setStatus = (status, statusText) => {
		for (const block of pendingTask.querySelectorAll('.js-photo_style_status')) {
			block.classList.toggle("hide", block.dataset.status !== status);
			if (statusText && block.dataset.status == status)
				block.querySelector(`.js-photo_style_status_text`).innerHTML = statusText;
		}
		pendingTask.dataset.status = status;
	};

	const onGeneratedVideo = (res) => {
		$(pendingTask).find(".js-photo_style_picture").html(res.file);
		const dirLink = pendingTask.querySelector('.js-photo_style_dir_link');
		if (dirLink)
			dirLink.innerHTML = res.dirLink;
		setStatus("done");
	};

	const unlockNewRequest = () => {
		$('[data-action="retry"]').removeAttr("onclick").removeClass("stnd-link_disabled");
	};

	pushstreamListeners[genId] = (message) => {
		if (message.status == 'DONE') {
			Spaces.api("services.ai.photoMotion.result", { Id: genId }, (res) => {
				if (res.code == 0) {
					onGeneratedVideo(res);
					unlockNewRequest();
				}
			}, { retry: 3 });
		} else if (message.status == 'ERROR') {
			console.log("[ai_photo_motion] error=" + message.error);
			$(pendingTask).find('.js-photo_style_picture .skeleton-shimmer').removeClass('skeleton-shimmer');
			setStatus("error");
			unlockNewRequest();
		} else if (message.status == 'CONVERTING') {
			setStatus("new", L("Видео конвертируется.."));
			unlockNewRequest();
		} else {
			setStatus("new", message.progress);
		}
	};
}

function initForm() {
	const form = $('#ai_request_form');
	if (!form.length)
		return;

	const nsfwInput = form.find('input[type="hidden"][name="Nsfw"]');
	let photoIsNSFW = !!+nsfwInput.val();
	let nsfwCheckSeq = 0;

	const validateForm = () => {
		const params = Url.serializeForm(form);
		const submitButton = form.find(`button[name="cfms"]`);
		const audioCheckbox = form.find(`input[type="checkbox"][name="Audio"]`);

		let errorsCount = 0;
		Spaces.view.setInputError(audioCheckbox, false);

		if (params.Audio) {
			if (params.Duration < 4) {
				Spaces.view.setInputError(audioCheckbox, L("Озвучка доступна только при длительности от 4 секунд."));
				errorsCount++;
			} else if (photoIsNSFW) {
				Spaces.view.setInputError(audioCheckbox, L("Озвучка недоступна для файлов с подобным содержанием."));
				errorsCount++;
			}
		}

		submitButton.toggleClass('stnd-link_disabled', errorsCount > 0);
		submitButton.prop("disabled", errorsCount > 0);
	};

	const setAudioLocked = (locked) => {
		const audioInput = form[0].querySelector('input[name="Audio"]');
		if (!audioInput)
			return;
		const label = audioInput.closest('.js-checkbox') || audioInput.closest('label');
		const descr = label && label.querySelector('.form-checkbox__descr');

		if (locked)
			audioInput.setAttribute('disabled', 'disabled');
		else
			audioInput.removeAttribute('disabled');
		if (label)
			label.classList.toggle('form-checkbox--is-disabled', locked);

		if (!locked)
			return;

		audioInput.checked = false;
		if (label) {
			label.classList.remove('form-checkbox_checked');
			label.classList.add('form-checkbox_w_descr');
		}
		if (descr) {
			descr.textContent = L('Недоступно для файлов 18+.');
			descr.classList.remove('hide');
		}
	};

	const checkNSFW = async () => {
		// Выбор другого файла не должен принимать ответ проверки предыдущего.
		const seq = ++nsfwCheckSeq;

		if (photoIsNSFW) {
			setAudioLocked(true);
			validateForm();
			return;
		}

		const params = Url.serializeForm(form);
		const fileId = +params.Fid;
		const fileType = params.Ftype ? +params.Ftype : Spaces.TYPES.PICTURE;
		if (!fileId)
			return;
		const response = await Spaces.asyncApi("files.file.nsfwCheck", {
			Type: fileType,
			Id: fileId,
		});
		if (seq !== nsfwCheckSeq)
			return;

		photoIsNSFW = response.code === 0 && response.is_nsfw;
		nsfwInput.val(photoIsNSFW ? 1 : 0);
		if (photoIsNSFW)
			setAudioLocked(true);
		validateForm();
	};

	const updateCost = debounce(() => {
		Spaces.api("services.ai.photoMotion.getCost", {
			CK: null,
			...Url.serializeForm(form),
		}, (response) => {
			if (response.code == 0) {
				const buttonLabel = form.find('button[data-action="process_photo"] .js-btn_val');
				buttonLabel.text(response.caption);
			}
		}, { requestId: "photoMotionGetCost" });
	}, 250);

	const costPerSecond = parseCosts(form.attr('data-cost-per-second'));
	const audioCostPerSecond = parseCosts(form.attr('data-audio-cost-per-second'));
	const promptDescr = form.attr('data-prompt-descr') || '';
	const promptAudioDescr = form.attr('data-prompt-audio-descr') || '';
	const promptPlaceholder = form.attr('data-prompt-placeholder') || '';
	const promptAudioPlaceholder = form.attr('data-prompt-audio-placeholder') || '';

	const updateDescriptions = () => {
		const params = Url.serializeForm(form);
		const audioOn = !!params.Audio;
		const promptLabel = form[0].querySelector('.js-text_input_prompt .label');
		setLabelText(promptLabel, audioOn ? promptAudioDescr : promptDescr);

		const promptInput = form[0].querySelector('[name="prompt"]');
		if (promptInput)
			promptInput.placeholder = audioOn ? promptAudioPlaceholder : promptPlaceholder;

		const audioInput = form[0].querySelector('input[name="Audio"]');
		const audioLabel = audioInput && audioInput.closest('label');
		const audioDescr = audioLabel && audioLabel.querySelector('.form-checkbox__descr');
		if (!audioDescr)
			return;

		if (photoIsNSFW) {
			setAudioLocked(true);
			return;
		}

		const duration = +params.Duration || 0;
		const withAudio = +audioCostPerSecond[params.resolution] || 0;
		const silent = +costPerSecond[params.resolution] || 0;
		const costDiff = duration * (withAudio - silent);
		if (costDiff > 0) {
			const coins = plural(costDiff, {
				one: '# монета',
				few: '# монеты',
				other: '# монет',
			});
			audioDescr.textContent = L('+{cost}', { cost: coins });
			audioDescr.classList.remove('hide');
		} else {
			audioDescr.textContent = '';
			audioDescr.classList.add('hide');
		}
		audioLabel.classList.toggle('form-checkbox_w_descr', costDiff > 0);
	};

	form.on('picturePicker:select', () => {
		// Новый файл: прошлый вердикт и блокировка озвучки к нему не относятся.
		photoIsNSFW = false;
		nsfwInput.val(0);
		setAudioLocked(false);
		updateDescriptions();
		checkNSFW();
	});
	checkNSFW();

	form.on('change input', 'input, textarea, select', () => updateCost());
	form.on('change', 'input, textarea, select', () => validateForm());
	form.on('change input', 'input[name="Duration"], input[name="resolution"], input[name="Audio"]', updateDescriptions);
}

function parseCosts(value) {
	if (!value)
		return {};
	try {
		return JSON.parse(value);
	} catch (e) {
		return {};
	}
}

function setLabelText(label, text) {
	if (!label || !text)
		return;
	for (const node of label.childNodes) {
		if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
			node.textContent = text + ':';
			return;
		}
	}
}

function destroy() {
	pushstreamListeners = {};
	pushstream.off('message', 'ai_photo_motion');
}

module.on("componentpage", init);
module.on("componentpagedone", destroy);
