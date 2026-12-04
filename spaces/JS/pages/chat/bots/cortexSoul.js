// Порт InteractivePixelPlasmaSoul из frontend/src/components/Modals/BotCharacter/BotCortexGrid.tsx LikeSpace.
import * as sidebar from '../../../widgets/swiper';
import { GRID_SIZE, SHIELD_ROWS, soulFormSdf, ZONE_COLORS, zoneAtSoulPoint } from './botCortex';

const FIREWORK_COLORS = ['#fbbf24', '#f472b6', '#38bdf8', '#34d399', '#c084fc'];
const VIBRATION_MS = {
	light: 20,
	medium: 40,
};

const SHIELD_INTERIOR_BOUNDS = SHIELD_ROWS.map((rowStr, row) => {
	if (row < 4 || row > 26)
		return null;
	const left = rowStr.indexOf('G');
	const right = rowStr.lastIndexOf('G');
	if (left === -1 || right <= left + 2)
		return null;
	return [left + 1, right - 1];
});

export function vibrate(strength) {
	if (navigator.vibrate)
		navigator.vibrate(VIBRATION_MS[strength]);
}

function isStrictlyInsideShield(row, col) {
	const bounds = SHIELD_INTERIOR_BOUNDS[row];
	return !!bounds && col >= bounds[0] && col <= bounds[1];
}

function hexToRgb(hex) {
	const n = parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function drawMiniHeart(ctx, x, y, s, color, alpha) {
	ctx.globalAlpha = alpha;
	ctx.fillStyle = color;
	ctx.fillRect(x - s, y - s, s, s);
	ctx.fillRect(x + s, y - s, s, s);
	ctx.fillRect(x - s, y, s * 3, s);
	ctx.fillRect(x, y + s, s, s);
}

function createStars() {
	return Array.from({ length: 38 }, (_, idx) => {
		let tint = '#eef2ff';
		if (idx % 7 === 0) {
			tint = '#c4b5fd';
		} else if (idx % 11 === 0) {
			tint = '#bae6fd';
		}
		return {
			x: ((idx * 37 + 13) % 97) / 97,
			y: ((idx * 53 + 29) % 97) / 97,
			size: idx % 5 === 0 ? 2 : 1,
			phase: idx * 1.17,
			tint,
		};
	});
}

function getSpeedMult(emotion) {
	if (emotion === 'guarded')
		return 1.45;
	if (emotion === 'radiant' || emotion === 'tipsy')
		return 1.25;
	if (emotion === 'melancholic' || emotion === 'chilled')
		return 0.45;
	return 0.78;
}

function getSpaceColors(weather) {
	if (weather === 'storm_fire')
		return [[0, '#2a101c'], [0.58, '#110a1a'], [1, '#07060d']];
	if (weather === 'rain_snow')
		return [[0, '#13203b'], [0.6, '#0a1024'], [1, '#050812']];
	if (weather === 'hearts')
		return [[0, '#261436'], [0.6, '#110b22'], [1, '#060712']];
	return [[0, '#181c3a'], [0.55, '#0c0f24'], [1, '#050610']];
}

export function createCortexSoul(stage, cortex, spirit, { isDisabled: disabled, onSelectZone, onInteractionState }) {
	const canvas = document.createElement('canvas');
	canvas.className = 'bot-cortex__canvas';
	stage.appendChild(canvas);
	const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	let selectedZone = null;
	let celebrateRequested = false;
	const phys = {
		grabbing: false,
		pullX: 0,
		pullY: 0,
		velPullX: 0,
		velPullY: 0,
		offsetX: 0,
		offsetY: 0,
		velX: 0,
		velY: 0,
		squash: 0,
		velSquash: 0,
		shakeEnergy: 0,
		dizzyTimer: 0,
		shieldFlash: 0,
		rejectedTimer: 0,
		playJoyTimer: 0,
		playFatigue: 0,
		boredFromPlay: false,
		petScore: 0,
		pettingTimer: 0,
		lastStrokeDir: 0,
		strokeAccumX: 0,
		hoverRipple: { x: 16, y: 16, strength: 0 },
		gyroX: 0,
		gyroY: 0,
		mouseNormX: 0,
		mouseNormY: 0,
		lastPx: 0,
		lastPy: 0,
		downPx: 0,
		downPy: 0,
		downAt: 0,
		simTime: 0,
		timeScale: 1,
		blink: 0,
		nextBlink: 2.4,
		jumpTimer: 0,
		fireworkNext: 0.7,
		lastReportedState: 'idle',
		particles: [],
		fireworks: [],
		stars: createStars(),
	};

	const spawnSparks = (cx, cy, color, count, kind = 'px') => {
		for (let i = 0; i < count; i += 1) {
			const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
			const spd = 4 + Math.random() * 8;
			phys.particles.push({
				x: cx,
				y: cy,
				vx: Math.cos(a) * spd,
				vy: Math.sin(a) * spd - (kind === 'heart' ? 5 : 2),
				life: 1,
				color,
				kind,
			});
		}
	};

	const launchFirework = (nx, ny) => {
		const c1 = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
		const c2 = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
		const bx = nx ?? 0.14 + Math.random() * 0.72;
		const by = ny ?? 0.14 + Math.random() * 0.32;
		const sparks = [];
		for (let i = 0; i < 12; i += 1) {
			const a = (Math.PI * 2 * i) / 12 + (Math.random() - 0.5) * 0.22;
			const spd = 0.24 + Math.random() * 0.2;
			sparks.push({
				x: bx,
				y: by,
				vx: Math.cos(a) * spd,
				vy: Math.sin(a) * spd,
				col: i % 2 === 0 ? c1 : c2,
			});
		}
		phys.fireworks.push({ life: 1, sparks });
	};

	const rejectGuardedTouch = (awayX, awayY) => {
		phys.shieldFlash = 1;
		phys.rejectedTimer = 1.6;
		phys.playJoyTimer = 0;
		phys.pettingTimer = 0;
		phys.pullX = 0;
		phys.pullY = 0;
		const mag = Math.hypot(awayX, awayY) || 1;
		phys.offsetX = Math.max(-0.9, Math.min(0.9, (-awayX / mag) * 0.85));
		phys.offsetY = Math.max(-0.9, Math.min(0.9, (-awayY / mag) * 0.85));
		vibrate('medium');
		spawnSparks(16, 13, '#f87171', 6);
	};

	const registerPlay = (amount, sparkColor) => {
		if (disabled)
			return;
		if (spirit.guarded) {
			rejectGuardedTouch(phys.mouseNormX, phys.mouseNormY);
			return;
		}
		phys.playFatigue = Math.min(100, phys.playFatigue + amount);
		if (phys.playFatigue >= 72) {
			phys.boredFromPlay = true;
			phys.playJoyTimer = 0;
			return;
		}
		phys.playJoyTimer = 1.6;
		vibrate('light');
		spawnSparks(16, 13, sparkColor, 7);
		if (spirit.canCelebrate) {
			phys.jumpTimer = 1.4;
			launchFirework();
		}
	};

	const normFromEvent = (e) => {
		const rect = stage.getBoundingClientRect();
		return {
			nx: ((e.clientX - rect.left) / rect.width - 0.5) * 2.4,
			ny: ((e.clientY - rect.top) / rect.height - 0.5) * 2.4,
			px: e.clientX,
			py: e.clientY,
		};
	};

	const onPointerDown = (e) => {
		const p = normFromEvent(e);
		stage.setPointerCapture(e.pointerId);
		sidebar.lock(true);
		phys.grabbing = true;
		phys.downPx = p.px;
		phys.downPy = p.py;
		phys.lastPx = p.px;
		phys.lastPy = p.py;
		phys.downAt = performance.now();
	};

	const petByStroke = (vx, vy) => {
		if (spirit.guarded)
			return;
		if (Math.abs(vx) <= 2.2 || Math.abs(vx) >= 28 || Math.abs(vy) >= 12)
			return;

		const dir = vx > 0 ? 1 : -1;
		if (dir !== phys.lastStrokeDir && Math.abs(phys.strokeAccumX) > 14) {
			phys.petScore = Math.min(5, phys.petScore + 1.35);
			phys.strokeAccumX = 0;
			if (phys.petScore >= 2.2) {
				phys.pettingTimer = 1.6;
				phys.playFatigue = Math.max(0, phys.playFatigue - 8);
				if (phys.playFatigue < 45)
					phys.boredFromPlay = false;
				spawnSparks(16 + (Math.random() - 0.5) * 7, 9, '#f472b6', 2, 'heart');
			}
		}
		phys.lastStrokeDir = dir;
		phys.strokeAccumX += vx;
	};

	const onPointerMove = (e) => {
		const p = normFromEvent(e);
		phys.mouseNormX = Math.max(-1, Math.min(1, p.nx));
		phys.mouseNormY = Math.max(-1, Math.min(1, p.ny));
		const vx = p.px - phys.lastPx;
		const vy = p.py - phys.lastPy;
		phys.lastPx = p.px;
		phys.lastPy = p.py;

		if (phys.grabbing && !disabled) {
			const dx = p.px - phys.downPx;
			const dy = p.py - phys.downPy;
			if (spirit.guarded) {
				phys.pullX = 0;
				phys.pullY = 0;
				if (Math.hypot(dx, dy) > 10) {
					const mag = Math.hypot(dx, dy) || 1;
					phys.offsetX = Math.max(-0.85, Math.min(0.85, (-dx / mag) * 0.75));
					phys.offsetY = Math.max(-0.85, Math.min(0.85, (-dy / mag) * 0.75));
					phys.shieldFlash = 1;
					phys.rejectedTimer = 1.6;
				}
				return;
			}

			const isTouch = e.pointerType === 'touch';
			if (isTouch)
				petByStroke(Math.max(-27, Math.min(27, vx)), vy);
			const speed = Math.hypot(vx, vy);
			if (speed > (isTouch ? 35 : 15)) {
				phys.shakeEnergy = Math.min(1.5, phys.shakeEnergy + speed * 0.012);
				if (phys.shakeEnergy > 1.0) {
					phys.dizzyTimer = 2.2;
					vibrate('medium');
					spawnSparks(16, 14, '#fbbf24', 6);
				}
			}
			const resist = phys.boredFromPlay ? 0.52 : 0.9;
			phys.pullX = Math.max(-0.94, Math.min(0.94, (dx / 80) * resist));
			phys.pullY = Math.max(-0.94, Math.min(0.94, (dy / 80) * resist));
			phys.offsetX = phys.pullX * 2.1;
			phys.offsetY = phys.pullY * 2.1;
			if (!phys.boredFromPlay && Math.hypot(phys.pullX, phys.pullY) > 0.22)
				phys.playJoyTimer = 0.65;
			return;
		}

		if (disabled)
			return;
		if (Math.hypot(p.nx, p.ny) >= 0.95)
			return;
		phys.hoverRipple.x = 16 + p.nx * 9.2;
		phys.hoverRipple.y = 15.5 + p.ny * 8.6;
		phys.hoverRipple.strength = Math.min(1, phys.hoverRipple.strength + 0.35);
		petByStroke(vx, vy);
	};

	const onPointerUp = (e) => {
		if (!phys.grabbing)
			return;
		phys.grabbing = false;
		sidebar.lock(false);
		const p = normFromEvent(e);
		const moved = Math.hypot(p.px - phys.downPx, p.py - phys.downPy);
		const elapsed = performance.now() - phys.downAt;

		if (moved < 10 && elapsed < 260) {
			if (Math.hypot(p.nx, p.ny) >= 0.98) {
				onSelectZone(null);
				return;
			}
			const clickedZone = zoneAtSoulPoint(p.nx, p.ny, phys.simTime, cortex.zoneWeights, cortex.activeZones);
			onSelectZone(selectedZone === clickedZone ? null : clickedZone);
			phys.squash = 0.28;
			phys.velSquash = 2.8;
			spawnSparks(16, 15, ZONE_COLORS[clickedZone], 6);
		} else if (spirit.guarded) {
			rejectGuardedTouch(p.px - phys.downPx, p.py - phys.downPy);
		} else if (Math.hypot(phys.pullX, phys.pullY) > 0.24) {
			registerPlay(22, '#fbbf24');
		}
	};

	const onOrientation = (e) => {
		if (typeof e.gamma !== 'number' || typeof e.beta !== 'number')
			return;
		phys.gyroX = Math.max(-1, Math.min(1, e.gamma / 38));
		phys.gyroY = Math.max(-1, Math.min(1, (e.beta - 45) / 38));
	};

	const getInteractionState = () => {
		if (phys.rejectedTimer > 0)
			return 'rejected';
		if (phys.dizzyTimer > 0)
			return 'dizzy';
		if (phys.pettingTimer > 0)
			return 'petting';
		if (phys.boredFromPlay)
			return 'bored';
		if (phys.playJoyTimer > 0)
			return 'playing';
		return 'idle';
	};

	const getTargetTimeScale = () => {
		if (prefersReducedMotion || disabled)
			return 0.08;
		if (!phys.grabbing && selectedZone)
			return 0.14;
		if (phys.boredFromPlay)
			return 0.42;
		return 1.0;
	};

	const stepPhysics = (dt) => {
		if (celebrateRequested) {
			celebrateRequested = false;
			phys.jumpTimer = 1.9;
			phys.playJoyTimer = 1.9;
			phys.velY -= 15;
			phys.velSquash -= 2.6;
			launchFirework(0.22, 0.22);
			launchFirework(0.78, 0.2);
			launchFirework(0.5, 0.15);
		}

		phys.timeScale += (getTargetTimeScale() - phys.timeScale) * Math.min(1, dt * 10);
		phys.simTime += dt * getSpeedMult(spirit.emotion) * phys.timeScale;

		if (!phys.grabbing) {
			phys.velPullX += (-150 * phys.pullX - 10.5 * phys.velPullX) * dt;
			phys.velPullY += (-150 * phys.pullY - 10.5 * phys.velPullY) * dt;
			phys.pullX += phys.velPullX * dt;
			phys.pullY += phys.velPullY * dt;
			phys.velX += (-120 * phys.offsetX - 9.5 * phys.velX) * dt;
			phys.velY += (-120 * phys.offsetY - 9.5 * phys.velY) * dt;
			phys.offsetX += phys.velX * dt;
			phys.offsetY += phys.velY * dt;
		}
		phys.velSquash += (-160 * phys.squash - 10 * phys.velSquash) * dt;
		phys.squash += phys.velSquash * dt;

		phys.shakeEnergy = Math.max(0, phys.shakeEnergy - dt * 1.4);
		phys.petScore = Math.max(0, phys.petScore - dt * 1.2);
		phys.hoverRipple.strength = Math.max(0, phys.hoverRipple.strength - dt * 2.8);
		phys.shieldFlash = Math.max(0, phys.shieldFlash - dt * 3.5);
		phys.rejectedTimer = Math.max(0, phys.rejectedTimer - dt);
		phys.dizzyTimer = Math.max(0, phys.dizzyTimer - dt);
		phys.pettingTimer = Math.max(0, phys.pettingTimer - dt);
		phys.playJoyTimer = Math.max(0, phys.playJoyTimer - dt);
		phys.jumpTimer = Math.max(0, phys.jumpTimer - dt);

		if (!phys.grabbing && phys.playFatigue > 0) {
			phys.playFatigue = Math.max(0, phys.playFatigue - dt * 9.5);
			if (phys.boredFromPlay && phys.playFatigue < 28)
				phys.boredFromPlay = false;
		}

		const state = getInteractionState();
		if (state !== phys.lastReportedState) {
			phys.lastReportedState = state;
			onInteractionState(state);
		}

		if (spirit.weather === 'fireworks' && !disabled) {
			phys.fireworkNext -= dt;
			if (phys.fireworkNext <= 0) {
				launchFirework();
				phys.fireworkNext = 1.1 + Math.random() * 1.1;
			}
		}
		for (let fi = phys.fireworks.length - 1; fi >= 0; fi -= 1) {
			const fw = phys.fireworks[fi];
			fw.life -= dt * 1.15;
			fw.sparks.forEach((sk) => {
				sk.x += sk.vx * dt;
				sk.y += sk.vy * dt;
				sk.vy += 0.28 * dt;
				sk.vx *= 0.25 ** dt;
			});
			if (fw.life <= 0)
				phys.fireworks.splice(fi, 1);
		}

		for (let i = phys.particles.length - 1; i >= 0; i -= 1) {
			const pt = phys.particles[i];
			pt.x += pt.vx * dt;
			pt.y += pt.vy * dt;
			if (pt.kind !== 'heart')
				pt.vy += 18 * dt;
			pt.life -= dt * (pt.kind === 'heart' ? 1.15 : 1.9);
			if (pt.life <= 0)
				phys.particles.splice(i, 1);
		}

		phys.nextBlink -= dt;
		if (phys.nextBlink <= 0) {
			phys.blink = 1;
			phys.nextBlink = 2.4 + Math.random() * 2.8;
		} else if (phys.blink > 0) {
			phys.blink = Math.max(0, phys.blink - dt * 6.5);
		}
	};

	const drawBackground = (ctx, w, h, now, dpr) => {
		const spaceGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, 8, w * 0.5, h * 0.5, w * 0.72);
		const spaceColors = disabled ? [[0, '#1e202c'], [1, '#101118']] : getSpaceColors(spirit.weather);
		spaceColors.forEach(([offset, color]) => spaceGrad.addColorStop(offset, color));
		ctx.fillStyle = spaceGrad;
		ctx.fillRect(0, 0, w, h);

		phys.stars.forEach((st) => {
			const sx = ((st.x * w - phys.gyroX * 8 * dpr + w) % w) | 0;
			const sy = ((st.y * h - phys.gyroY * 6 * dpr + h) % h) | 0;
			const twinkle = 0.24 + 0.62 * (0.5 + 0.5 * Math.sin(now * 0.0024 + st.phase));
			ctx.globalAlpha = disabled ? twinkle * 0.35 : twinkle;
			ctx.fillStyle = st.tint;
			ctx.fillRect(sx, sy, st.size * dpr, st.size * dpr);
		});
		ctx.globalAlpha = 1;

		if (disabled || spirit.weather !== 'fireworks')
			return;
		phys.fireworks.forEach((fw) => {
			ctx.globalAlpha = Math.max(0, fw.life);
			fw.sparks.forEach((sk) => {
				const s = (fw.life > 0.5 ? 3 : 2) * dpr;
				ctx.fillStyle = sk.col;
				ctx.fillRect(Math.round(sk.x * w), Math.round(sk.y * h), s, s);
			});
		});
		ctx.globalAlpha = 1;
	};

	const getPixelAlpha = (isDim, dist, isTriggered) => {
		if (isDim)
			return 0.22;
		if (dist > -0.14)
			return isTriggered ? 0.88 : 0.64;
		return isTriggered ? 1.0 : 0.88;
	};

	const drawSoul = (ctx, layout, body, now) => {
		const { ox, oy, pxSize } = layout;
		const t = phys.simTime;
		const activeZones = cortex.activeZones;
		for (let r = 0; r < GRID_SIZE; r += 1) {
			for (let c = 0; c < GRID_SIZE; c += 1) {
				if (!disabled && spirit.guarded && !isStrictlyInsideShield(r, c))
					continue;
				let rx = (c - (15.5 + body.shiftX)) / (9.1 * body.sx);
				let ry = (r - (15.0 + body.shiftY)) / (8.4 * body.sy);
				if (body.tilt) {
					const cs = Math.cos(body.tilt);
					const sn = Math.sin(body.tilt);
					const tx = rx * cs - ry * sn;
					ry = rx * sn + ry * cs;
					rx = tx;
				}
				const ang = Math.atan2(ry, rx);
				const align = body.pullMag > 0.01 ? Math.max(0, Math.cos(ang - body.pullAng)) : 0;
				const cornerStretch = align ** 2.2 * body.pullMag * 0.72;
				const sidePinch = (1 - Math.abs(Math.cos(ang - body.pullAng))) ** 2 * body.pullMag * 0.15;
				const wobble = 0.04 * Math.sin(ang * 3 + t * 1.8) + 0.025 * Math.cos(ang * 5 - t * 1.4);
				const baseR = Math.hypot(rx, ry) - soulFormSdf(cortex.soulForm, rx, ry, t);
				const dist = Math.hypot(rx, ry) - (baseR + wobble + cornerStretch - sidePinch);
				if (dist > 0)
					continue;

				const zone = zoneAtSoulPoint(rx, ry, t, cortex.zoneWeights, activeZones);
				const isTriggered = activeZones.includes(zone);
				const isMatch = body.activeZone === zone;
				const hDist = Math.hypot(c - phys.hoverRipple.x, r - phys.hoverRipple.y);
				const hoverGlint = phys.hoverRipple.strength > 0.04 && hDist < 4.5 ?
					(1 - hDist / 4.5) * 0.24 * phys.hoverRipple.strength :
					0;
				const rgb = hexToRgb(ZONE_COLORS[zone]);
				const livePulse = isTriggered ? 1.14 + 0.14 * Math.sin(now * 0.007 + (c + r) * 0.28) : 0.78;
				let shimmer = livePulse + 0.12 * Math.sin(c * 0.45 + r * 0.35 + t * 2.6) + hoverGlint;
				if (isMatch)
					shimmer = 1.32;
				if (phys.boredFromPlay)
					shimmer *= 0.8;
				if (disabled) {
					const gray = Math.round((rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11) * 0.85);
					ctx.fillStyle = `rgb(${gray},${gray},${gray})`;
					ctx.globalAlpha = 0.62;
				} else {
					ctx.fillStyle = `rgb(${rgb.map((value) => Math.min(255, Math.round(value * shimmer))).join(',')})`;
					ctx.globalAlpha = getPixelAlpha(!!body.activeZone && !isMatch, dist, isTriggered);
				}
				ctx.fillRect(ox + c * pxSize, oy + r * pxSize, pxSize + 0.4, pxSize + 0.4);
			}
		}

		ctx.globalAlpha = disabled ? 0.25 : 0.76;
		ctx.fillStyle = '#ffffff';
		const hlX = Math.round(10 + body.shiftX);
		const hlY = Math.round(9 + body.shiftY);
		if (hlX >= 1 && hlX < 29 && hlY >= 1 && hlY < 29) {
			ctx.fillRect(ox + hlX * pxSize, oy + hlY * pxSize, pxSize * 2, pxSize);
			ctx.fillRect(ox + (hlX - 1) * pxSize, oy + (hlY + 1) * pxSize, pxSize, pxSize);
		}
		ctx.globalAlpha = 1;
	};

	const drawFace = (ctx, layout, body, now) => {
		const { ox, oy, pxSize } = layout;
		const lookX = Math.round(
			(spirit.guarded ? -phys.mouseNormX * 0.8 : phys.mouseNormX * 1.4) + body.shiftX * 0.8 + phys.pullX * 1.4
		);
		const lookY = Math.round(
			(spirit.guarded ? -phys.mouseNormY * 0.5 : phys.mouseNormY * 0.9) + body.shiftY * 0.8 + phys.pullY * 1.2
		);
		const eyeR = 13 + lookY;
		const leftC = 11 + lookX;
		const rightC = 18 + lookX;
		const blinkClosed = phys.blink > 0.55 || disabled;
		const eyeLight = disabled ? '#94a3b8' : '#ffffff';
		const eyeSoft = '#cbd5e1';
		const px = (cc, rr, color) => {
			if (cc < 0 || cc >= 32 || rr < 0 || rr >= 32)
				return;
			ctx.fillStyle = 'rgba(11, 13, 28, 0.55)';
			ctx.fillRect(ox + cc * pxSize, oy + rr * pxSize + Math.max(1, pxSize * 0.25), pxSize, pxSize);
			ctx.fillStyle = color;
			ctx.fillRect(ox + cc * pxSize, oy + rr * pxSize, pxSize, pxSize);
		};
		const smile = (color) => {
			px(14 + lookX, eyeR + 4, color);
			px(15 + lookX, eyeR + 5, color);
			px(16 + lookX, eyeR + 5, color);
			px(17 + lookX, eyeR + 4, color);
		};
		const happyEyes = (row) => {
			[leftC, rightC].forEach((ec) => {
				px(ec, row + 1, eyeLight);
				px(ec + 1, row, eyeLight);
				px(ec + 2, row + 1, eyeLight);
			});
		};
		const sleepyEyes = () => {
			[leftC, rightC].forEach((ec) => {
				px(ec, eyeR + 1, eyeSoft);
				px(ec + 1, eyeR + 1, eyeSoft);
				px(ec + 2, eyeR + 1, eyeSoft);
			});
		};

		if (disabled) {
			sleepyEyes();
			px(15 + lookX, eyeR + 4, eyeSoft);
			px(16 + lookX, eyeR + 4, eyeSoft);
		} else if (phys.dizzyTimer > 0) {
			const flip = Math.floor(now / 120) % 2;
			[leftC, rightC].forEach((ec) => {
				px(ec + flip, eyeR, eyeLight);
				px(ec + 2 - flip, eyeR, eyeLight);
				px(ec + 1, eyeR + 1, '#fbbf24');
				px(ec + 2 - flip, eyeR + 2, eyeLight);
				px(ec + flip, eyeR + 2, eyeLight);
			});
			px(15 + lookX, eyeR + 4, eyeLight);
			px(16 + lookX, eyeR + 4, eyeLight);
			px(15 + lookX, eyeR + 5, eyeLight);
			px(16 + lookX, eyeR + 5, eyeLight);
		} else if (phys.pettingTimer > 0) {
			[leftC, rightC].forEach((ec) => {
				px(ec, eyeR + 1, eyeLight);
				px(ec + 1, eyeR + 2, eyeLight);
				px(ec + 2, eyeR + 1, eyeLight);
			});
			smile(eyeLight);
			px(leftC, eyeR + 3, '#fb7185');
			px(rightC + 2, eyeR + 3, '#fb7185');
		} else if (phys.boredFromPlay) {
			sleepyEyes();
			px(15 + lookX, eyeR + 4, eyeSoft);
			px(16 + lookX, eyeR + 4, eyeSoft);
			const zy = 4 + (Math.floor(now / 380) % 3);
			px(23, zy, '#cbd5e1');
			px(24, zy, '#cbd5e1');
			px(23, zy + 1, '#cbd5e1');
			px(23, zy + 2, '#cbd5e1');
			px(24, zy + 2, '#cbd5e1');
		} else if (isPlayingFace(body)) {
			happyEyes(eyeR);
			[14, 15, 16, 17].forEach((col) => px(col + lookX, eyeR + 4, eyeLight));
			px(15 + lookX, eyeR + 5, '#fb7185');
			px(16 + lookX, eyeR + 5, '#fb7185');
			px(leftC, eyeR + 3, '#fda4af');
			px(rightC + 2, eyeR + 3, '#fda4af');
		} else if (spirit.emotion === 'guarded' || phys.rejectedTimer > 0) {
			px(leftC, eyeR, '#f87171');
			px(leftC + 1, eyeR, '#f87171');
			px(leftC + 2, eyeR + 1, '#f87171');
			px(leftC + 3, eyeR + 1, '#f87171');
			px(rightC + 2, eyeR, '#f87171');
			px(rightC + 1, eyeR, '#f87171');
			px(rightC, eyeR + 1, '#f87171');
			px(rightC - 1, eyeR + 1, '#f87171');
			px(leftC + 1, eyeR + 1, eyeLight);
			px(leftC + 1, eyeR + 2, eyeLight);
			px(leftC + 2, eyeR + 2, eyeLight);
			px(leftC + 3, eyeR + 2, '#fecdd3');
			px(rightC + 1, eyeR + 1, eyeLight);
			px(rightC + 1, eyeR + 2, eyeLight);
			px(rightC, eyeR + 2, eyeLight);
			px(rightC - 1, eyeR + 2, '#fecdd3');
			px(15 + lookX, eyeR + 4, '#fda4af');
			px(16 + lookX, eyeR + 4, '#fda4af');
			px(14 + lookX, eyeR + 5, '#fda4af');
			px(17 + lookX, eyeR + 5, '#fda4af');
		} else if (spirit.emotion === 'wary') {
			[0, 1, 2].forEach((i) => {
				px(leftC + i, eyeR + 1, '#fde68a');
				px(rightC + i, eyeR + 1, '#fde68a');
			});
			px(leftC + 1, eyeR + 2, eyeLight);
			px(rightC + 1, eyeR + 2, eyeLight);
			px(14 + lookX, eyeR + 5, eyeSoft);
			px(15 + lookX, eyeR + 5, eyeSoft);
			px(16 + lookX, eyeR + 5, eyeSoft);
			px(17 + lookX, eyeR + 4, eyeSoft);
		} else if (spirit.emotion === 'radiant') {
			happyEyes(eyeR);
			smile(eyeLight);
			px(leftC, eyeR + 3, '#fda4af');
			px(rightC + 2, eyeR + 3, '#fda4af');
		} else if (spirit.emotion === 'smitten') {
			for (let r1 = 0; r1 < (blinkClosed ? 1 : 3); r1 += 1) {
				px(leftC + 1, eyeR + r1, eyeLight);
				px(leftC + 2, eyeR + r1, eyeLight);
			}
			px(rightC, eyeR + 1, eyeLight);
			px(rightC + 1, eyeR, eyeLight);
			px(rightC + 2, eyeR + 1, eyeLight);
			smile(eyeLight);
			px(leftC, eyeR + 3, '#fb7185');
			px(rightC + 2, eyeR + 3, '#fb7185');
		} else if (spirit.emotion === 'tipsy') {
			px(leftC + 1, eyeR, eyeLight);
			px(leftC + 2, eyeR, eyeLight);
			px(leftC + 1, eyeR + 1, '#fde047');
			px(leftC + 2, eyeR + 1, eyeLight);
			px(rightC, eyeR + 1, eyeLight);
			px(rightC + 1, eyeR + 1, eyeLight);
			px(rightC, eyeR + 2, eyeLight);
			px(rightC + 1, eyeR + 2, '#fde047');
			px(14 + lookX, eyeR + 5, eyeLight);
			px(15 + lookX, eyeR + 4, eyeLight);
			px(16 + lookX, eyeR + 5, eyeLight);
			px(17 + lookX, eyeR + 4, eyeLight);
		} else if (spirit.emotion === 'chilled') {
			sleepyEyes();
			px(leftC + 1, eyeR + 2, eyeLight);
			px(rightC + 1, eyeR + 2, eyeLight);
			px(15 + lookX, eyeR + 4, eyeSoft);
			px(16 + lookX, eyeR + 4, eyeSoft);
		} else if (spirit.emotion === 'melancholic') {
			for (let r2 = 0; r2 < (blinkClosed ? 1 : 2); r2 += 1) {
				px(leftC + 1, eyeR + 1 + r2, eyeLight);
				px(leftC + 2, eyeR + 1 + r2, eyeLight);
				px(rightC, eyeR + 1 + r2, eyeLight);
				px(rightC + 1, eyeR + 1 + r2, eyeLight);
			}
			px(15 + lookX, eyeR + 4, eyeSoft);
			px(16 + lookX, eyeR + 4, eyeSoft);
			px(14 + lookX, eyeR + 5, eyeSoft);
			px(17 + lookX, eyeR + 5, eyeSoft);
			px(rightC + 1, eyeR + 3 + (Math.floor(now * 0.004) % 3), '#7dd3fc');
		} else {
			for (let r4 = 0; r4 < (blinkClosed ? 1 : 3); r4 += 1) {
				px(leftC + 1, eyeR + r4, eyeLight);
				px(leftC + 2, eyeR + r4, eyeLight);
				px(rightC, eyeR + r4, eyeLight);
				px(rightC + 1, eyeR + r4, eyeLight);
			}
			smile(eyeSoft);
		}
	};

	const drawShield = (ctx, layout, now) => {
		if (disabled || !spirit.guarded)
			return;
		const { ox, oy, pxSize } = layout;
		const full = spirit.shieldStrength === 'full';
		const alpha = Math.min(1, (full ? 0.8 : 0.44) + 0.16 * Math.sin(now * 0.005) + phys.shieldFlash * 0.35);
		let outerColor = full ? '#f87171' : '#fbbf24';
		if (phys.shieldFlash > 0.3)
			outerColor = '#ffffff';
		const innerColor = full ? '#fecaca' : '#fde68a';
		SHIELD_ROWS.forEach((rowStr, sr) => {
			[...rowStr].forEach((ch, sc) => {
				if (ch === 'S') {
					ctx.globalAlpha = alpha;
					ctx.fillStyle = outerColor;
					ctx.fillRect(ox + sc * pxSize, oy + sr * pxSize, pxSize, pxSize);
				} else if (ch === 'G' && full) {
					ctx.globalAlpha = alpha * 0.85;
					ctx.fillStyle = innerColor;
					ctx.fillRect(ox + sc * pxSize, oy + sr * pxSize, pxSize, pxSize);
				}
			});
		});
		ctx.globalAlpha = 1;
	};

	const drawParticles = (ctx, layout) => {
		const { ox, oy, pxSize } = layout;
		phys.particles.forEach((pt) => {
			const x = ox + Math.round(pt.x) * pxSize;
			const y = oy + Math.round(pt.y) * pxSize;
			if (pt.kind === 'heart') {
				drawMiniHeart(ctx, x, y, Math.max(2, pxSize * 0.55), pt.color, Math.max(0, pt.life));
				return;
			}
			ctx.globalAlpha = Math.max(0, pt.life);
			ctx.fillStyle = pt.color;
			ctx.fillRect(x, y, pxSize, pxSize);
		});
		ctx.globalAlpha = 1;
	};

	const isHopping = () => {
		if (disabled || spirit.guarded)
			return false;
		if (phys.jumpTimer > 0)
			return true;
		return spirit.canCelebrate && !phys.boredFromPlay && !selectedZone;
	};

	const isPlayingFace = (body) => {
		if (spirit.guarded)
			return false;
		if (phys.playJoyTimer > 0)
			return true;
		return phys.grabbing && body.pullMag > 0.22;
	};

	const getBody = (now) => {
		const t = phys.simTime;
		const tilt = (spirit.emotion === 'tipsy' ? Math.sin(t * 2.2) * 0.14 : 0) + phys.gyroX * 0.24;
		const bob = Math.sin(t * 2.2) * (phys.boredFromPlay ? 0.24 : 0.45);
		const hopY = isHopping() ?
			-Math.abs(Math.sin(now * (phys.jumpTimer > 0 ? 0.014 : 0.0055))) * (phys.jumpTimer > 0 ? 3.5 : 1.4) :
			0;
		const squash = spirit.guarded ? 0 : phys.squash;
		const rawShiftX = phys.offsetX + phys.gyroX * 2.0;
		const rawShiftY = phys.offsetY + phys.gyroY * 1.8 + bob + hopY;
		const clamp = (value) => (spirit.guarded ? Math.max(-0.85, Math.min(0.85, value)) : value);
		return {
			tilt,
			pullMag: spirit.guarded ? 0 : Math.hypot(phys.pullX, phys.pullY),
			pullAng: Math.atan2(phys.pullY, phys.pullX),
			sx: (1 + Math.sin(t * 2.2) * 0.03) * (1 + squash * 0.42),
			sy: (1 / (1 + Math.sin(t * 2.2) * 0.03)) * (1 - squash * 0.34),
			shiftX: clamp(rawShiftX),
			shiftY: clamp(rawShiftY),
			activeZone: phys.grabbing ? null : selectedZone,
		};
	};

	const drawHalo = (ctx, layout, body) => {
		const { ox, oy, pxSize, totalPx } = layout;
		let haloColor = ZONE_COLORS[cortex.dominantZone];
		if (body.activeZone) {
			haloColor = ZONE_COLORS[body.activeZone];
		} else if (phys.pettingTimer > 0) {
			haloColor = '#f472b6';
		} else if (spirit.guarded) {
			haloColor = '#f87171';
		}
		const cx = ox + (16 + body.shiftX) * pxSize;
		const cy = oy + (15.5 + body.shiftY) * pxSize;
		const halo = ctx.createRadialGradient(cx, cy, totalPx * 0.12, cx, cy, totalPx * 0.52);
		halo.addColorStop(0, `${haloColor}42`);
		halo.addColorStop(1, 'rgba(0,0,0,0)');
		ctx.fillStyle = halo;
		ctx.beginPath();
		ctx.arc(cx, cy, totalPx * 0.52, 0, Math.PI * 2);
		ctx.fill();
	};

	let rafId = 0;
	let lastTs = performance.now();
	const drawFrame = (now) => {
		const dt = Math.min(0.05, (now - lastTs) / 1000);
		lastTs = now;
		stepPhysics(dt);

		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const rect = canvas.getBoundingClientRect();
		const w = Math.max(120, Math.round(rect.width * dpr));
		const h = Math.max(120, Math.round(rect.height * dpr));
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
		}
		const ctx = canvas.getContext('2d');
		ctx.clearRect(0, 0, w, h);
		drawBackground(ctx, w, h, now, dpr);

		const pxSize = Math.floor((Math.min(w, h) * 0.84) / GRID_SIZE);
		const totalPx = pxSize * GRID_SIZE;
		const layout = {
			pxSize,
			totalPx,
			ox: Math.floor((w - totalPx) * 0.5),
			oy: Math.floor((h - totalPx) * 0.5),
		};
		const body = getBody(now);
		drawHalo(ctx, layout, body);
		drawSoul(ctx, layout, body, now);
		drawFace(ctx, layout, body, now);
		drawShield(ctx, layout, now);
		drawParticles(ctx, layout);
		rafId = requestAnimationFrame(drawFrame);
	};

	stage.addEventListener('pointerdown', onPointerDown);
	stage.addEventListener('pointermove', onPointerMove);
	stage.addEventListener('pointerup', onPointerUp);
	stage.addEventListener('pointercancel', onPointerUp);
	window.addEventListener('deviceorientation', onOrientation);
	rafId = requestAnimationFrame(drawFrame);

	return {
		setSelectedZone(zone) {
			selectedZone = zone;
		},
		celebrate() {
			celebrateRequested = true;
		},
		destroy() {
			cancelAnimationFrame(rafId);
			window.removeEventListener('deviceorientation', onOrientation);
		},
	};
}
