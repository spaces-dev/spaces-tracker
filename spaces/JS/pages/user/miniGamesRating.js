import module from "module";
import { L } from "../../core/l10n";
import { Spaces } from "../../spacesLib";

module.on("componentpage", async () => {
	const section = document.getElementById("anketa_mini_games");
	const place = section.querySelector(".js-mini_games_place");
	const status = section.querySelector(".js-mini_games_status");
	const favorite = section.querySelector(".js-mini_games_favorite");
	const player = await loadPlayer(section.dataset.userId);

	section.querySelectorAll(".js-mini_games_skeleton").forEach((skeleton) => skeleton.classList.add("hide"));
	// l10n-set context="game-rating"
	if (!player) {
		status.textContent = L("Не удалось загрузить");
		favorite.textContent = L("Не удалось загрузить");
	} else if (!player.gamesPlayed) {
		status.textContent = L("Нет сыгранных партий");
		favorite.textContent = L("Пока нет");
	} else {
		place.textContent = player.place;
		favorite.textContent = player.favoriteGame.title;
	}
	// l10n-reset
});

async function loadPlayer(userId) {
	const widget = document.getElementById("mini_games_dialog") ?? document.getElementById("mini_games_dialog_template");
	const url = new URL(`/api/games/ratings/player/${userId}`, widget.dataset.url);
	url.searchParams.set("lang", Spaces.params.lang);
	try {
		const response = await fetch(url, {
			headers: {
				Authorization: `Bearer ${widget.dataset.token}`,
			},
		});
		if (response.status === 404)
			return {};
		return response.ok ? await response.json() : undefined;
	} catch {
		return undefined;
	}
}
