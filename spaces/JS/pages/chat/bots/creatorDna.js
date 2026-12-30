import module from 'module';
import { loadScript } from 'loader';
import $ from '../../../jquery';

const TEMPERAMENTS = ['Sanguine', 'Choleric', 'Melancholic', 'Phlegmatic'];

function getField(name) {
	return document.querySelector(`#bot_dna [name="${name}"]`);
}

function setRange(name, value) {
	const input = getField(name);
	input.value = value;
	input.dispatchEvent(new Event('input'));
}

function updateBar() {
	document.querySelectorAll('.js-bot_dna_segment').forEach((segment) => {
		segment.style.width = `${getField(segment.dataset.name).value}%`;
	});
}

function updatePortrait() {
	const portrait = document.getElementById('bot_dna_portrait');
	for (const name of TEMPERAMENTS)
		portrait.setAttribute(name.toLowerCase(), getField(name).value);
}

function balanceTemperaments(changedName) {
	const remaining = 100 - getField(changedName).value;
	const others = TEMPERAMENTS.filter((name) => name !== changedName);
	const total = others.reduce((sum, name) => sum + Number(getField(name).value), 0);
	const shares = others.map((name) => {
		const weight = total ? getField(name).value / total * remaining : remaining / others.length;
		return { name, value: Math.floor(weight), rest: weight % 1 };
	});
	const extra = remaining - shares.reduce((sum, share) => sum + share.value, 0);
	shares.sort((a, b) => b.rest - a.rest);
	shares.forEach((share, i) => setRange(share.name, share.value + (i < extra ? 1 : 0)));
}

function getRandomInt(min, max) {
	return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle() {
	const weights = TEMPERAMENTS.map(() => getRandomInt(5, 65));
	const total = weights.reduce((sum, weight) => sum + weight, 0);
	TEMPERAMENTS.forEach((name, i) => setRange(name, Math.round(weights[i] / total * 100)));
	balanceTemperaments(TEMPERAMENTS[0]);
	setRange('Openness', getRandomInt(15, 95));
	setRange('Flirtiness', getRandomInt(5, 90));
	setRange('Boredom_sensitivity', getRandomInt(15, 90));

	const humorStyle = getField('humor_style');
	humorStyle.selectedIndex = getRandomInt(0, humorStyle.options.length - 1);
	$(humorStyle).trigger('change');
}

module.on('componentpage', () => {
	document.getElementById('bot_dna').addEventListener('input', (e) => {
		if (!TEMPERAMENTS.includes(e.target.name))
			return;
		balanceTemperaments(e.target.name);
		updateBar();
		updatePortrait();
	});
	$('#main').action('ai_bot_dna_shuffle', (e) => {
		e.preventDefault();
		shuffle();
		updateBar();
		updatePortrait();
	});
	updateBar();
	updatePortrait();
	if (!customElements.get('chatl-preview'))
		loadScript(document.getElementById('bot_dna_portrait').dataset.scriptUrl);
});
