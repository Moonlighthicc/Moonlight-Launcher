<script lang="ts">
	import { getDisplayIconSrc, getLoaderLogo, isAssetIcon } from "$lib/icons/logos";

	let { icon, loader, alt = "", size = 32, class: className = "", selected = false }: {
		icon: string | null; loader: string; alt?: string; size?: number; class?: string; selected?: boolean;
	} = $props();

	const source = $derived(getDisplayIconSrc(icon, loader));
	let failedSource = $state<string | null>(null);
	let frozenSource = $state<string | null>(null);
	let canvas: HTMLCanvasElement;
	const shown = $derived(failedSource === source ? getLoaderLogo(loader) : source);

	function capture(image: HTMLImageElement) {
		frozenSource = null;
		if (!canvas || !image.isConnected || isAssetIcon(shown) || !image.naturalWidth || !image.naturalHeight) return;
		const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
		canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
		canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
		const context = canvas.getContext("2d");
		if (!context) return;
		// Drawing an animated HTML image uses its default frame, or its first frame.
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		try {
			const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
			if (!pixels.some((value, index) => index % 4 === 3 && value !== 0)) return;
		} catch {
			// If the webview disallows reading the frame, leave the live image visible.
			return;
		}
		frozenSource = shown;
	}
</script>

<span class="avatar {className}" class:frozen={frozenSource === shown} class:selected style:--avatar-size="{size}px">
	{#key shown}
		<img src={shown} {alt} loading="lazy" decoding="async" draggable="false"
			onload={(event) => { if (event.currentTarget instanceof HTMLImageElement) capture(event.currentTarget); }}
			onerror={() => { failedSource = source; }} />
	{/key}
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
</span>

<style>
	.avatar { position: relative; display: inline-block; flex: none; width: var(--avatar-size); aspect-ratio: 1; }
	img, canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
	canvas { visibility: hidden; }
	.frozen img { opacity: 0; }
	.frozen canvas { visibility: visible; }
	@media (prefers-reduced-motion: no-preference) {
		:global([data-instance-uuid]:hover) .frozen img, .frozen.selected img { opacity: 1; }
		:global([data-instance-uuid]:hover) .frozen canvas, .frozen.selected canvas { visibility: hidden; }
	}
</style>
