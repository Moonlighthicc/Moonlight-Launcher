<script lang="ts">
	import type { Snippet } from "svelte";
	import { sidebarMarqueeMotion } from "$lib/utils/sidebarMarquee";

	let {
		username,
		suffix,
		title,
	}: { username: string; suffix?: Snippet; title?: string } = $props();
	let viewport: HTMLSpanElement | undefined = $state();
	let text: HTMLSpanElement | undefined = $state();
	let overflowing = $state(false);

	$effect(() => {
		const clip = viewport;
		const line = text;
		if (!clip || !line) return;
		const reducedMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		);
		let animation: Animation | undefined;
		let distance = 0;

		function measure() {
			if (!clip || !line) return;
			const next =
				clip.clientWidth > 0 ? line.offsetWidth - clip.clientWidth : 0;
			overflowing = next > 0;
			const offset = next > 0 && !reducedMotion.matches ? -next : 0;
			if (offset === distance) return;
			distance = offset;
			animation?.cancel();
			animation = undefined;
			if (distance) {
				const { keyframes, duration } = sidebarMarqueeMotion(
					distance,
					1.25,
				);
				animation = line.animate(keyframes, {
					duration,
					iterations: Infinity,
				});
			}
		}

		const observer = new ResizeObserver(measure);
		observer.observe(clip);
		observer.observe(line);
		reducedMotion.addEventListener("change", measure);
		measure();
		return () => {
			observer.disconnect();
			reducedMotion.removeEventListener("change", measure);
			animation?.cancel();
		};
	});
</script>

<span
	class="profile-name"
	data-overflowing={overflowing || undefined}
	bind:this={viewport}
	{title}
>
	{#key username}
		<span class="name-line" bind:this={text}>
			{username}{#if suffix}{@render suffix()}{/if}
		</span>
	{/key}
</span>

<style>
	.profile-name {
		display: block;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
	}

	.profile-name[data-overflowing] {
		text-align: left;
	}

	.name-line {
		display: inline-block;
		width: max-content;
	}
</style>
