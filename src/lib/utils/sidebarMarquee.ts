export function sidebarMarqueeMotion(offset: number, timeScale = 1) {
	const base = Math.max(4000, (Math.abs(offset) / 28 + 3) * 1000);
	const startPause = base * 0.18;
	const travel = base * 0.31 * 1.15;
	const endPause = base * 0.07;
	const cycle = startPause + 2 * travel + endPause;
	const start = "translateX(0)";
	const end = `translateX(${offset}px)`;
	return {
		keyframes: [
			{ transform: start, offset: 0 },
			{
				transform: start,
				offset: startPause / cycle,
				easing: "ease-in-out",
			},
			{ transform: end, offset: (startPause + travel) / cycle },
			{
				transform: end,
				offset: (startPause + travel + endPause) / cycle,
				easing: "ease-in-out",
			},
			{ transform: start, offset: 1 },
		],
		duration: cycle * timeScale,
	};
}
