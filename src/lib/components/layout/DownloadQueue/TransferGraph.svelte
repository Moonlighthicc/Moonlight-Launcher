<script lang="ts">
	import { onMount } from "svelte";

	let { bytesPerSecond }: { bytesPerSecond: number } = $props();
	const interval = 300;
	const step = 5;
	const width = 120;
	const height = 26;
	const count = width / step + 2;
	let samples = $state<number[]>(Array(count).fill(0));
	let offset = $state(0);
	const points = $derived.by(() => {
		const peak = Math.max(1, ...samples);
		return samples.map((rate, i) => `${i * step},${height - 2 - rate / peak * (height - 4)}`).join(" ");
	});

	onMount(() => {
		const motion = matchMedia("(prefers-reduced-motion: reduce)");
		let last = performance.now();
		let frame = 0;
		function tick(now: number) {
			const steps = Math.floor((now - last) / interval);
			if (steps > 0) {
				last += steps * interval;
				const rate = Number.isFinite(bytesPerSecond) ? Math.max(0, bytesPerSecond) : 0;
				const missed = Math.min(count - 1, steps - 1);
				samples = [...samples.slice(missed + 1), ...Array<number>(missed).fill(0), rate];
			}
			offset = motion.matches ? step : step * (now - last) / interval;
			frame = requestAnimationFrame(tick);
		}
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	});
</script>

<svg aria-hidden="true" viewBox="0 0 {width} {height}" preserveAspectRatio="none">
	<polyline {points} transform="translate({-offset},0)" />
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}

	polyline {
		fill: none;
		vector-effect: non-scaling-stroke;
	}


	polyline {
		stroke: var(--download-generic, currentColor);
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
