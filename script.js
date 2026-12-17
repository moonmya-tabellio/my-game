// ===== ① 준비 =====
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const isTouchDevice = "ontouchstart" in window || navigator.maxTouchPoints > 0;
const pauseButton = document.getElementById("pause-button");
const muteButton = document.getElementById("mute-button");
document.body.classList.toggle("touch-device", isTouchDevice);

// ===== ② 상태 변수 =====
// 현재 눌린 좌우 방향키와 플레이어가 있는 레인을 저장합니다.
const keys = {
	ArrowLeft: false,
	ArrowRight: false,
};

// 적의 개수, 크기, 시작 속도를 설정합니다.
const enemyCount = 5;
const enemySize = 15;
const extraEnemySpacing = 24;
const minEnemyCenterDistance = enemySize * 2 + extraEnemySpacing;
const enemySpeeds = [2.3, 2.8, 3.3, 3.8, 4.3];
const maxEnemiesPerLane = 2;
const framesPerSpeedIncrease = 1800;
const maxEnemySpeedIncrease = 2;
let elapsedPlayingFrames = 0;
const gameDurationMs = 60000;
const timerSpeedMultiplier = 2;
let remainingTimeMs = gameDurationMs;
let lastTimerUpdateTime = 0;
// 과제 완성도와 충돌 한 번당 감점 점수입니다.
let completion = 100;
const collisionPenalty = 10;
const highScoreStorageKey = "myGameHighScore";
let highScore = Number(localStorage.getItem(highScoreStorageKey)) || 0;
let isNewHighScore = false;
let gameState = "start";
let isMuted = false;
const hitSound = new Audio("hit.wav");
const pointSound = new Audio("point.wav");
const backgroundMusic = new Audio("main.bgm.wav");
backgroundMusic.loop = true;
// true이면 충돌 판정 영역을 빨간 테두리로 표시합니다.
const showHitbox = true;

// 화면과 게임 요소의 좌표 및 크기를 한곳에서 조정합니다.
const layout = {
	roadX: 150,
	roadY: 0,
	roadWidth: 500,
	roadHeight: 600,
	farRoadWidth: 360,
	laneCount: 5,
	laneDashLength: 14,
	playerCenterX: 400,
	playerBodyY: 540,
	playerBodySize: 40,
	cloudSpeed: 2,
	hudY: 20,
	hudPadding: 12,
	// [창문 설정] 왼쪽 벽 창문의 네 꼭짓점 좌표입니다. (오른쪽은 자동으로 좌우 대칭)
	// 순서: [도로쪽-먼 위, 도로쪽-가까운 아래, 바깥쪽-가까운 아래, 바깥쪽-먼 위]
	// 위에서부터 먼 창문 → 가까운 창문 순서이고, 숫자는 [x, y]입니다.
	windowShapes: [
		[[164, 49], [150, 167], [87, 74], [110, -29]],
		[[149, 185], [132, 327], [55, 215], [83, 90]],
		[[127, 365], [107, 541], [12, 403], [47, 249]],
	],
};

let playerLaneIndex = Math.floor(layout.laneCount / 2);
const startingPlayerLaneIndex = playerLaneIndex;

// 배경과 게임 요소에 사용할 색을 정합니다.
const colors = {
	side: "#e8e9e6",
	road: "#b6bdcd",
	roadFar: "#828eaa",
	laneLine: "#fff",
	playerBody: "#fff",
	enemy: "#595963",
	text: "#fff",
	// [창문 색]
	windowGlass: "#9acff3",
	windowFrame: "#3f4c52",
};

// 적마다 레인을 하나씩 맡아, 각 레인의 가운데에서 시작합니다.
const vanishingX = canvas.width / 2;
const enemyLaneIndices = [];

for (let index = 0; index < enemyCount; index += 1) {
	enemyLaneIndices.push(getRandomEnemyLane());
}

const enemies = Array.from({ length: enemyCount }, (_, index) => ({
	x: getLaneX(enemyLaneIndices[index], 0),
	y: -enemySize,
	speed: enemySpeeds[index],
	size: enemySize,
}));

let cloudOffsetY = 0;
let collidingEnemyIndices = new Set();
let paperParticles = [];

// ===== ③ 이벤트 =====
document.addEventListener("keydown", (event) => {
	console.log(event.key);
	if (event.key.toLowerCase() === "m" && !event.repeat) {
		toggleMute();
	}
	if (backgroundMusic.paused && !isMuted && gameState !== "gameover") {
		playBackgroundMusic();
	}

	if (gameState === "start") {
		gameState = "playing";
		remainingTimeMs = gameDurationMs;
		lastTimerUpdateTime = Date.now();
		if (Object.hasOwn(keys, event.key)) {
			keys[event.key] = true;
		}
		if (event.key.startsWith("Arrow") || event.key === " ") {
			event.preventDefault();
		}
		return;
	}

	if (gameState === "gameover") {
		if (event.key.toLowerCase() === "r" && !event.repeat) {
			resetGame();
		}
		if (event.key.startsWith("Arrow") || event.key === " ") {
			event.preventDefault();
		}
		return;
	}

	if (event.key.toLowerCase() === "p" && !event.repeat) {
		togglePause();
		return;
	}

	if (gameState === "paused") {
		if (event.key.startsWith("Arrow") || event.key === " ") {
			event.preventDefault();
		}
		return;
	}

	if (Object.hasOwn(keys, event.key)) {
		// 키를 누르고 있는 동안 반복 이동하지 않도록 최초 입력만 처리합니다.
		if (!keys[event.key]) {
			if (event.key === "ArrowLeft") {
				playerLaneIndex = Math.max(0, playerLaneIndex - 1);
			} else {
				playerLaneIndex = Math.min(layout.laneCount - 1, playerLaneIndex + 1);
			}
		}
		keys[event.key] = true;
	}

	if (event.key.startsWith("Arrow") || event.key === " ") {
		event.preventDefault();
	}
});

document.addEventListener("keyup", (event) => {
	if (Object.hasOwn(keys, event.key)) {
		keys[event.key] = false;
	}

	if (event.key.startsWith("Arrow") || event.key === " ") {
		event.preventDefault();
	}
});

pauseButton.addEventListener("click", togglePause);
muteButton.addEventListener("click", toggleMute);

canvas.addEventListener("touchstart", (event) => {
	event.preventDefault();
	const touch = event.changedTouches[0];
	if (!touch) {
		return;
	}

	if (backgroundMusic.paused && !isMuted && gameState !== "gameover") {
		playBackgroundMusic();
	}

	if (gameState === "start") {
		gameState = "playing";
		remainingTimeMs = gameDurationMs;
		lastTimerUpdateTime = Date.now();
		return;
	}
	if (gameState !== "playing") {
		return;
	}

	const canvasBounds = canvas.getBoundingClientRect();
	const direction = touch.clientX < canvasBounds.left + canvasBounds.width / 2 ? -1 : 1;
	playerLaneIndex = Math.max(0, Math.min(layout.laneCount - 1, playerLaneIndex + direction));
}, { passive: false });

canvas.addEventListener("touchmove", (event) => {
	event.preventDefault();
}, { passive: false });

document.addEventListener("touchstart", (event) => {
	if (event.target instanceof Element && event.target.closest("#mobile-controls")) {
		return;
	}
	if (gameState !== "start" && gameState !== "gameover") {
		return;
	}

	event.preventDefault();
	if (gameState === "gameover") {
		resetGame();
		return;
	}

	if (backgroundMusic.paused && !isMuted) {
		playBackgroundMusic();
	}
	gameState = "playing";
	remainingTimeMs = gameDurationMs;
	lastTimerUpdateTime = Date.now();
}, { passive: false });

// ===== ④ 함수들 =====
function toggleMute() {
	isMuted = !isMuted;
	hitSound.muted = isMuted;
	pointSound.muted = isMuted;
	backgroundMusic.muted = isMuted;
	updateMobileButtons();
}

function togglePause() {
	if (gameState === "playing") {
		const now = Date.now();
		const elapsedMs = Math.max(0, now - lastTimerUpdateTime);
		remainingTimeMs = Math.max(0, remainingTimeMs - elapsedMs * timerSpeedMultiplier);
		lastTimerUpdateTime = now;
		if (remainingTimeMs === 0) {
			endGame();
		} else {
			gameState = "paused";
		}
	} else if (gameState === "paused") {
		lastTimerUpdateTime = Date.now();
		gameState = "playing";
	}
	updateMobileButtons();
}

function updateMobileButtons() {
	const isPaused = gameState === "paused";
	pauseButton.hidden = gameState !== "playing" && !isPaused;
	pauseButton.textContent = isPaused ? "▶" : "Ⅱ";
	pauseButton.setAttribute("aria-label", isPaused ? "게임 재개" : "일시정지");
	muteButton.textContent = isMuted ? "🔇" : "🔊";
	muteButton.setAttribute("aria-label", isMuted ? "음소거 해제" : "음소거");
	muteButton.setAttribute("aria-pressed", String(isMuted));
}

function getRandomEnemyLane(excludedIndex = -1) {
	const laneCounts = Array(layout.laneCount).fill(0);
	for (const [index, laneIndex] of enemyLaneIndices.entries()) {
		if (index !== excludedIndex) {
			laneCounts[laneIndex] += 1;
		}
	}

	const availableLaneSlots = [];
	for (const [laneIndex, count] of laneCounts.entries()) {
		for (let slot = count; slot < maxEnemiesPerLane; slot += 1) {
			availableLaneSlots.push(laneIndex);
		}
	}
	if (availableLaneSlots.length === 0) {
		throw new Error("레인마다 장애물을 2개까지만 배치할 수 있습니다.");
	}
	return availableLaneSlots[Math.floor(Math.random() * availableLaneSlots.length)];
}

// 깊이에 따라 도로 안에서의 레인 위치와 물체 크기를 계산합니다.
function getPerspectiveDepth(y) {
	return Math.max(0, Math.min(1, y / canvas.height));
}

function getLaneX(laneIndex, depth) {
	const farRoadLeft = vanishingX - layout.farRoadWidth / 2;
	const farRoadRight = vanishingX + layout.farRoadWidth / 2;
	const roadLeft = farRoadLeft + (layout.roadX - farRoadLeft) * depth;
	const roadRight = farRoadRight + (layout.roadX + layout.roadWidth - farRoadRight) * depth;
	return roadLeft + (roadRight - roadLeft) * (laneIndex + 0.5) / layout.laneCount;
}

function getRoadBounds(y) {
	const depth = getPerspectiveDepth(y);
	const farRoadLeft = vanishingX - layout.farRoadWidth / 2;
	const farRoadRight = vanishingX + layout.farRoadWidth / 2;
	return {
		left: farRoadLeft + (layout.roadX - farRoadLeft) * depth,
		right: farRoadRight + (layout.roadX + layout.roadWidth - farRoadRight) * depth,
	};
}

// 두 사각형의 가로와 세로가 모두 겹치는지 확인합니다.
function checkCollision(rectA, rectB) {
	return rectA.x < rectB.x + rectB.width
		&& rectA.x + rectA.width > rectB.x
		&& rectA.y < rectB.y + rectB.height
		&& rectA.y + rectA.height > rectB.y;
}

function separateEnemiesByLane() {
	for (let laneIndex = 0; laneIndex < layout.laneCount; laneIndex += 1) {
		const laneEnemies = enemies
			.filter((_, index) => enemyLaneIndices[index] === laneIndex)
			.sort((enemyA, enemyB) => enemyB.y - enemyA.y);

		for (let index = 1; index < laneEnemies.length; index += 1) {
			const aheadEnemy = laneEnemies[index - 1];
			const behindEnemy = laneEnemies[index];
			if (aheadEnemy.y - behindEnemy.y < minEnemyCenterDistance) {
				behindEnemy.y = aheadEnemy.y - minEnemyCenterDistance;
			}
		}
	}

	for (const [index, enemy] of enemies.entries()) {
		enemy.x = getLaneX(enemyLaneIndices[index], getPerspectiveDepth(enemy.y));
	}
}

function playSound(audio) {
	if (isMuted || audio.error) {
		return;
	}

	audio.currentTime = 0;
	const playRequest = audio.play();
	if (playRequest !== undefined) {
		playRequest.catch((error) => {
			if (error.name !== "NotAllowedError"
				&& error.name !== "NotSupportedError"
				&& error.name !== "AbortError") {
				console.error("효과음 재생 실패:", error);
			}
		});
	}
}

function playBackgroundMusic() {
	if (isMuted || gameState === "gameover" || backgroundMusic.error) {
		return;
	}

	const playRequest = backgroundMusic.play();
	if (playRequest !== undefined) {
		playRequest.catch((error) => {
			if (error.name !== "NotAllowedError"
				&& error.name !== "NotSupportedError"
				&& error.name !== "AbortError") {
				console.error("배경 음악 재생 실패:", error);
			}
		});
	}
}

function endGame() {
	gameState = "gameover";
	backgroundMusic.pause();
	if (completion > highScore) {
		highScore = completion;
		localStorage.setItem(highScoreStorageKey, String(highScore));
		isNewHighScore = true;
	}
	playSound(pointSound);
}

function spawnPaperParticles(y) {
	for (let index = 0; index < 22; index += 1) {
		const size = 12 + Math.random() * 8;
		const particleX = size + Math.random() * (canvas.width - size * 2);
		const particleY = Math.max(10, Math.min(canvas.height - 12, y + (Math.random() - 0.5) * 180));
		const roadBounds = getRoadBounds(particleY);
		const side = particleX < vanishingX ? -1 : 1;
		const life = 80 + Math.random() * 20;
		paperParticles.push({
			x: particleX,
			y: particleY,
			size,
			side,
			vx: side * (3 + Math.random() * 2),
			vy: (Math.random() - 0.5) * 3,
			rotation: Math.random() * Math.PI,
			rotationSpeed: (Math.random() - 0.5) * 0.24,
			life,
			hasReachedBackground: particleX + size / 2 <= roadBounds.left
				|| particleX - size / 2 >= roadBounds.right,
		});
	}
}

function updatePaperParticles() {
	paperParticles = paperParticles.filter((particle) => particle.life > 0);
	for (const particle of paperParticles) {
		particle.x += particle.vx;
		particle.y += particle.vy;
		particle.rotation += particle.rotationSpeed;
		particle.life -= 1;

		const roadBounds = getRoadBounds(particle.y);
		if (particle.side < 0 && particle.x + particle.size / 2 <= roadBounds.left) {
			particle.hasReachedBackground = true;
		} else if (particle.side > 0 && particle.x - particle.size / 2 >= roadBounds.right) {
			particle.hasReachedBackground = true;
		}
	}
}

function drawPaperParticles() {
	for (const particle of paperParticles) {
		ctx.save();
		const fadeAlpha = Math.min(1, particle.life / 12);
		ctx.globalAlpha = fadeAlpha * (particle.hasReachedBackground ? 1 : 0.28);
		ctx.translate(particle.x, particle.y);
		ctx.rotate(particle.rotation);
		ctx.fillStyle = "#fffaf0";
		ctx.strokeStyle = "#454545";
		ctx.lineWidth = 1.5;
		ctx.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * 0.7);
		ctx.strokeRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * 0.7);
		ctx.restore();
	}
}

// 게임을 처음 상태로 되돌리고 다시 시작합니다.
function resetGame() {
	completion = 100;
	gameState = "playing";
	remainingTimeMs = gameDurationMs;
	lastTimerUpdateTime = Date.now();
	playBackgroundMusic();
	isNewHighScore = false;
	elapsedPlayingFrames = 0;
	playerLaneIndex = startingPlayerLaneIndex;
	collidingEnemyIndices = new Set();
	paperParticles = [];
	for (const key of Object.keys(keys)) {
		keys[key] = false;
	}
	enemyLaneIndices.length = 0;
	for (const [index, enemy] of enemies.entries()) {
		enemyLaneIndices.push(getRandomEnemyLane());
		enemy.x = getLaneX(enemyLaneIndices[index], 0);
		enemy.y = -enemy.size;
		enemy.speed = enemySpeeds[index];
	}
}

// ===== 창문 그리기 (v3 창문 스타일 + 꼭짓점 직접 지정) =====
// side: 왼쪽 -1, 오른쪽 1 (오른쪽은 x를 좌우 대칭으로 뒤집어 계산)
function drawWindow(side, shape) {
	const toPoint = ([x, y]) => ({ x: side < 0 ? x : 2 * vanishingX - x, y });
	const [p1, p2, p3, p4] = shape.map(toPoint);

	const tracePath = () => {
		ctx.beginPath();
		ctx.moveTo(p1.x, p1.y);
		ctx.lineTo(p2.x, p2.y);
		ctx.lineTo(p3.x, p3.y);
		ctx.lineTo(p4.x, p4.y);
		ctx.closePath();
	};

	// 깊이: 창문이 화면 아래쪽일수록 가깝다고 보고 밝게, 위쪽일수록 어둡게 합니다.
	const centerY = (p1.y + p2.y + p3.y + p4.y) / 4;
	const depth = getPerspectiveDepth(centerY);

	// 유리
	tracePath();
	ctx.fillStyle = colors.windowGlass;
	ctx.fill();
	ctx.fillStyle = `rgba(20, 40, 50, ${0.45 * (1 - depth)})`;
	ctx.fill();

	// 유리 안쪽에만 구름을 그려 창밖 풍경을 표현합니다.
	ctx.save();
	tracePath();
	ctx.clip();
	const pointAt = (u, v) => ({
		x: p1.x * (1 - u) * (1 - v) + p2.x * (1 - u) * v + p3.x * u * v + p4.x * u * (1 - v),
		y: p1.y * (1 - u) * (1 - v) + p2.y * (1 - u) * v + p3.y * u * v + p4.y * u * (1 - v),
	});
	const windowWidth = (Math.hypot(p4.x - p1.x, p4.y - p1.y)
		+ Math.hypot(p3.x - p2.x, p3.y - p2.y)) / 2;
	const windowHeight = (Math.hypot(p2.x - p1.x, p2.y - p1.y)
		+ Math.hypot(p3.x - p4.x, p3.y - p4.y)) / 2;
	const windowVerticalSpan = ((p2.y - p1.y) + (p3.y - p4.y)) / 2;
	const cloudShapes = [
		[[-0.34, 0.16, 0.34, 0.38], [-0.16, -0.02, 0.28, 0.66], [0.08, -0.12, 0.34, 0.8], [0.34, 0.08, 0.32, 0.52]],
		[[-0.36, 0.08, 0.31, 0.46], [-0.12, 0.02, 0.37, 0.62], [0.18, -0.08, 0.25, 0.75], [0.38, 0.16, 0.27, 0.36]],
		[[-0.38, 0.14, 0.27, 0.34], [-0.2, -0.1, 0.3, 0.72], [0.1, 0.04, 0.37, 0.5], [0.36, -0.06, 0.29, 0.66]],
	];
	const drawCloud = (u, v, width, height, shape) => {
		const scroll = (cloudOffsetY % windowVerticalSpan) / windowVerticalSpan;
		for (const cycle of [-1, 0, 1]) {
			for (const [offsetX, offsetY, radiusX, radiusY] of shape) {
				const center = pointAt(u + offsetX * width, v + scroll + cycle + offsetY * height);
				ctx.beginPath();
				ctx.ellipse(
					center.x,
					center.y,
					windowWidth * width * radiusX,
					windowHeight * height * radiusY,
					0,
					0,
					Math.PI * 2,
				);
				ctx.fill();
			}
		}
	};
	ctx.fillStyle = `rgba(245, 250, 252, ${0.65 + depth * 0.25})`;
	drawCloud(0.34, 0.28, 0.62, 0.3, cloudShapes[depth < 0.35 ? 0 : 1]);
	drawCloud(0.7, 0.67, 0.48, 0.25, cloudShapes[depth > 0.65 ? 2 : 1]);
	ctx.restore();

	// 창살: 각 변의 중점을 이어 창문과 같이 기울어지게 합니다.
	const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
	const roadSideMid = mid(p1, p2);
	const outerSideMid = mid(p4, p3);
	const farMid = mid(p1, p4);
	const nearMid = mid(p2, p3);
	ctx.strokeStyle = colors.windowFrame;
	ctx.lineWidth = 1.5 + 1.5 * depth;
	ctx.beginPath();
	ctx.moveTo(roadSideMid.x, roadSideMid.y);
	ctx.lineTo(outerSideMid.x, outerSideMid.y);
	ctx.moveTo(farMid.x, farMid.y);
	ctx.lineTo(nearMid.x, nearMid.y);
	ctx.stroke();

	// 창틀
	tracePath();
	ctx.lineWidth = 2.5 + 3 * depth;
	ctx.lineJoin = "round";
	ctx.stroke();
}

function drawWindows() {
	if (gameState !== "paused") {
		cloudOffsetY += layout.cloudSpeed;
	}
	for (const shape of layout.windowShapes) {
		drawWindow(-1, shape);
		drawWindow(1, shape);
	}
}
// ===== 창문 그리기 끝 =====

// ===== ⑤ 게임 루프 =====
function gameLoop() {
	if (gameState !== "paused") {
		updatePaperParticles();
	}

	// 플레이어를 현재 레인의 가운데에 배치합니다.
	const playerDepth = getPerspectiveDepth(layout.playerBodyY + layout.playerBodySize / 2);
	layout.playerCenterX = getLaneX(playerLaneIndex, playerDepth);
	const playerHitbox = {
		x: layout.playerCenterX - layout.playerBodySize / 2,
		y: layout.playerBodyY,
		width: layout.playerBodySize,
		height: layout.playerBodySize,
	};

	// 지우기: 이전 프레임의 화면을 지웁니다.
	ctx.clearRect(0, 0, canvas.width, canvas.height);

	if (gameState === "playing") {
		const now = Date.now();
		const elapsedMs = Math.max(0, now - lastTimerUpdateTime);
		remainingTimeMs = Math.max(0, remainingTimeMs - elapsedMs * timerSpeedMultiplier);
		lastTimerUpdateTime = now;
		if (remainingTimeMs === 0) {
			endGame();
		} else {
			elapsedPlayingFrames += 1;
			// 적은 무작위로 정한 레인을 따라가며, 아래로 벗어나면 새 레인 위쪽에서 다시 시작합니다.
			for (const [index, enemy] of enemies.entries()) {
				enemy.speed = enemySpeeds[index]
					+ Math.min(elapsedPlayingFrames / framesPerSpeedIncrease, maxEnemySpeedIncrease);
				enemy.y += enemy.speed;
				if (enemy.y - enemy.size > canvas.height) {
					enemy.y = -enemy.size;
					enemyLaneIndices[index] = getRandomEnemyLane(index);
				}
			}
			separateEnemiesByLane();

			// 적과 새로 충돌할 때마다 한 번씩 감점합니다.
			const currentCollisions = new Set();
			for (const [index, enemy] of enemies.entries()) {
				const enemyHitbox = {
					x: enemy.x - enemy.size,
					y: enemy.y - enemy.size,
					width: enemy.size * 2,
					height: enemy.size * 2,
				};
				if (checkCollision(playerHitbox, enemyHitbox)) {
					currentCollisions.add(index);
					if (!collidingEnemyIndices.has(index)) {
						console.log("충돌!");
						completion = Math.max(0, completion - collisionPenalty);
						spawnPaperParticles(enemy.y);
						playSound(hitSound);
					}
				}
			}
			collidingEnemyIndices = currentCollisions;
			if (completion === 0) {
				endGame();
			}
		}
	}

	// 그리기: 배경과 위쪽이 좁은 사다리꼴 도로를 그립니다.
	ctx.fillStyle = colors.side;
	ctx.fillRect(0, 0, canvas.width, canvas.height);

	const roadGradient = ctx.createLinearGradient(0, layout.roadY, 0, canvas.height);
	roadGradient.addColorStop(0, colors.roadFar);
	roadGradient.addColorStop(1, colors.road);
	ctx.fillStyle = roadGradient;
	ctx.beginPath();
	ctx.moveTo(vanishingX - layout.farRoadWidth / 2, layout.roadY);
	ctx.lineTo(vanishingX + layout.farRoadWidth / 2, layout.roadY);
	ctx.lineTo(layout.roadX + layout.roadWidth, canvas.height);
	ctx.lineTo(layout.roadX, canvas.height);
	ctx.closePath();
	ctx.fill();

	// 벽의 창문을 그립니다.
	drawWindows();

	// 종이 조각은 도로 바깥 배경에만 표시합니다.
	drawPaperParticles();

	// 레인 구분선을 흰색으로 그립니다.
	ctx.strokeStyle = colors.laneLine;
	for (let laneIndex = 1; laneIndex < layout.laneCount; laneIndex += 1) {
		let y = layout.roadY;
		while (y < canvas.height) {
			const depth = getPerspectiveDepth(y);
			const dashLength = Math.max(2, layout.laneDashLength * depth);
			const endY = Math.min(y + dashLength, canvas.height);
			ctx.lineWidth = Math.max(1.5, 3 * depth);
			ctx.beginPath();
			ctx.moveTo(getLaneX(laneIndex - 0.5, depth), y);
			ctx.lineTo(getLaneX(laneIndex - 0.5, getPerspectiveDepth(endY)), endY);
			ctx.stroke();
			y = endY + Math.max(2, layout.laneDashLength * depth);
		}
	}

	// 적 배열을 순회하며 화면에 모두 그립니다.
	ctx.save();
	ctx.beginPath();
	ctx.moveTo(vanishingX - layout.farRoadWidth / 2, layout.roadY);
	ctx.lineTo(vanishingX + layout.farRoadWidth / 2, layout.roadY);
	ctx.lineTo(layout.roadX + layout.roadWidth, canvas.height);
	ctx.lineTo(layout.roadX, canvas.height);
	ctx.closePath();
	ctx.clip();
	for (const enemy of enemies) {
		ctx.fillStyle = colors.enemy;
		ctx.beginPath();
		ctx.arc(enemy.x, enemy.y, enemy.size, 0, Math.PI * 2);
		ctx.fill();
		if (showHitbox) {
			ctx.strokeStyle = "red";
			ctx.lineWidth = 2;
			ctx.strokeRect(
				enemy.x - enemy.size,
				enemy.y - enemy.size,
				enemy.size * 2,
				enemy.size * 2,
			);
		}
	}
	ctx.restore();

	// 화면 아래 가운데에 플레이어를 그립니다.
	ctx.fillStyle = colors.playerBody;
	ctx.fillRect(
		layout.playerCenterX - layout.playerBodySize / 2,
		layout.playerBodyY,
		layout.playerBodySize,
		layout.playerBodySize,
	);
	if (showHitbox) {
		ctx.strokeStyle = "red";
		ctx.lineWidth = 2;
		ctx.strokeRect(playerHitbox.x, playerHitbox.y, playerHitbox.width, playerHitbox.height);
	}

	// 길 위쪽에 제한시간과 과제 완성도를 표시합니다.
	const remainingSeconds = Math.ceil(remainingTimeMs / 1000);
	const hudBoxFill = "rgba(15, 23, 42, 0.86)";
	const hudBoxBorder = "rgba(255, 255, 255, 0.7)";
	const timerBoxX = layout.roadX + layout.hudPadding - 8;
	const scoreBoxRight = layout.roadX + layout.roadWidth - layout.hudPadding;

	ctx.fillStyle = hudBoxFill;
	ctx.fillRect(timerBoxX, layout.hudY - 6, 126, 32);
	ctx.strokeStyle = hudBoxBorder;
	ctx.strokeRect(timerBoxX, layout.hudY - 6, 126, 32);

	ctx.fillStyle = hudBoxFill;
	ctx.fillRect(scoreBoxRight - 190, layout.hudY - 8, 190, 48);
	ctx.strokeStyle = hudBoxBorder;
	ctx.strokeRect(scoreBoxRight - 190, layout.hudY - 8, 190, 48);

	ctx.fillStyle = remainingSeconds <= 10 ? "#ff3333" : colors.text;
	ctx.font = "16px sans-serif";
	ctx.textBaseline = "top";
	ctx.textAlign = "center";
	ctx.fillText(`제한시간 ${remainingSeconds}초`, timerBoxX + 63, layout.hudY + 2);

	ctx.fillStyle = colors.text;
	ctx.textAlign = "center";
	ctx.fillText(`과제 완성도 ${completion}점`, scoreBoxRight - 95, layout.hudY - 1);
	ctx.font = "12px sans-serif";
	ctx.fillText(`최고 점수 ${highScore}점`, scoreBoxRight - 95, layout.hudY + 19);

	if (gameState === "start") {
		ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.fillStyle = colors.text;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = "bold 38px sans-serif";
		ctx.fillText("우당탕탕 과제 제출 기한을 지켜라", canvas.width / 2, canvas.height / 2 - 140);
		ctx.font = "18px sans-serif";
		ctx.fillText(
			"플레이어가 과제를 들고 교수님 연구실로 달리면서 장애물을 피하는 게임",
			canvas.width / 2,
			canvas.height / 2 - 85,
		);
		ctx.font = "16px sans-serif";
		ctx.fillText("방향키를 사용하여 방해물을 피하기", canvas.width / 2, canvas.height / 2 - 25);
		ctx.fillText("방해물과 1번 부딪히면 완성도가 10점씩 깎임", canvas.width / 2, canvas.height / 2 + 5);
		ctx.fillText(
			"제한시간 내에 방해물을 피하고 완성도 높은 과제를 제출하자",
			canvas.width / 2,
			canvas.height / 2 + 35,
		);
		if (Math.floor(Date.now() / 500) % 2 === 0) {
			ctx.font = "16px sans-serif";
			ctx.fillText(
				isTouchDevice ? "화면을 터치해 시작" : "아무 키나 눌러 시작",
				canvas.width / 2,
				canvas.height / 2 + 110,
			);
		}
	} else if (gameState === "paused") {
		ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.fillStyle = colors.text;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = "bold 48px sans-serif";
		ctx.fillText("일시정지", canvas.width / 2, canvas.height / 2 - 20);
		ctx.font = "18px sans-serif";
		ctx.fillText("P 키를 눌러 계속", canvas.width / 2, canvas.height / 2 + 35);
	} else if (gameState === "gameover") {
		// 게임 오버 안내를 화면 가운데에 표시합니다.
		ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.fillStyle = colors.text;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = "bold 56px sans-serif";
		ctx.fillText("GAME OVER", canvas.width / 2, canvas.height / 2 - 60);
		ctx.font = "28px sans-serif";
		ctx.fillText(`최종 점수: ${completion}`, canvas.width / 2, canvas.height / 2);
		ctx.font = "22px sans-serif";
		ctx.fillText(`최고 점수: ${highScore}`, canvas.width / 2, canvas.height / 2 + 38);
		if (isNewHighScore) {
			ctx.fillText("신기록!", canvas.width / 2, canvas.height / 2 + 72);
		}
		ctx.font = "18px sans-serif";
		ctx.fillText(
			isTouchDevice ? "화면을 터치해 다시 시작" : "R 키를 눌러 다시 시작",
			canvas.width / 2,
			canvas.height / 2 + 110,
		);
	}

	if (!isTouchDevice) {
		ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
		ctx.fillRect(canvas.width - 112, canvas.height - 28, 104, 20);
		ctx.fillStyle = colors.text;
		ctx.font = "12px sans-serif";
		ctx.textAlign = "right";
		ctx.textBaseline = "top";
		ctx.fillText(isMuted ? "음소거 켬 (M)" : "음소거 끔 (M)", canvas.width - 8, canvas.height - 24);
	}

	updateMobileButtons();
	requestAnimationFrame(gameLoop);
}

// ===== ⑥ 시동 =====
playBackgroundMusic();
gameLoop();