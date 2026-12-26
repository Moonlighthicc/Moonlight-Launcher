<script lang="ts">
	import { onDestroy } from "svelte";
	import { SvelteMap } from "svelte/reactivity";
	import { t } from "$lib/i18n";
	import { windowSlide } from "$lib/utils/animations";
	import type { PackGalleryImage } from "$lib/utils/modpackVersions";

	let { index, count, imageAt, onstep, onclose }: {
		index: number;
		count: number;
		imageAt: (i: number) => PackGalleryImage;
		onstep: (i: number) => void;
		onclose: () => void;
	} = $props();

	const image = $derived(imageAt(index));
	const caption = $derived([image.title, image.description].filter(Boolean).join(" · "));
	let zoom = $state(1);
	let panX = $state(0);
	let panY = $state(0);
	let animating = $state(false);
	let imgEl = $state<HTMLImageElement>();
	let controlsVisible = $state(true);
	let idleTimer: ReturnType<typeof setTimeout> | undefined;

	function wake() {
		controlsVisible = true;
		clearTimeout(idleTimer);
		idleTimer = setTimeout(() => (controlsVisible = false), 2000);
	}


	function step(delta: number) {
		if (count < 2) return;
		onstep((index + delta + count) % count);
		resetViewerTransform();
		wake();
	}

	function show(node: HTMLDialogElement) {
		node.showModal();
		wake();
		return { destroy: () => node.close() };
	}

	function keydown(event: KeyboardEvent) {
		if (!["ArrowLeft", "ArrowRight", "Escape"].includes(event.key)) return;
		event.stopPropagation();
		event.preventDefault();
		if (event.key === "Escape") {
			if (!event.repeat) onclose();
		} else step(event.key === "ArrowLeft" ? -1 : 1);
	}

	onDestroy(() => {
		clearTimeout(idleTimer);
		clearTimeout(animTimer);
	});
	const MIN_ZOOM = 1;
	const MAX_ZOOM = 6;
	const DOUBLE_TAP_ZOOM = 2.5;
	let animTimer: ReturnType<typeof setTimeout> | undefined;

	/** Ограничивает сдвиг, чтобы картинка не уезжала за края экрана. */
	function clampPan() {
		if (!imgEl) return;
		const maxX = Math.max(0, (imgEl.offsetWidth * zoom - window.innerWidth) / 2);
		const maxY = Math.max(0, (imgEl.offsetHeight * zoom - window.innerHeight) / 2);
		panX = Math.min(maxX, Math.max(-maxX, panX));
		panY = Math.min(maxY, Math.max(-maxY, panY));
	}

	/** Зум вокруг точки на экране: эта точка картинки остаётся под пальцем/курсором. */
	function zoomAt(nextZoom: number, clientX: number, clientY: number) {
		if (!imgEl) return;
		const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
		if (next === zoom) return;
		if (next === MIN_ZOOM) {
			zoom = 1;
			panX = 0;
			panY = 0;
		} else {
			const rect = imgEl.getBoundingClientRect();
			const cx = rect.left + rect.width / 2;
			const cy = rect.top + rect.height / 2;
			const k = next / zoom;
			// Центр картинки без сдвига = текущий центр минус текущий сдвиг.
			panX = clientX - (cx - panX) - k * (clientX - cx);
			panY = clientY - (cy - panY) - k * (clientY - cy);
			zoom = next;
			clampPan();
		}
		wake();
	}

	/** Плавный зум (двойной тап). */
	function animateZoom(nextZoom: number, clientX: number, clientY: number) {
		animating = true;
		zoomAt(nextZoom, clientX, clientY);
		clearTimeout(animTimer);
		animTimer = setTimeout(() => (animating = false), 260);
	}

	/** Колесо мыши и тачпад (щипок = ctrl + колесо). Слушатель не пассивный, чтобы не скроллить страницу. */
	function wheelZoom(node: HTMLElement) {
		const onWheel = (event: WheelEvent) => handleWheel(event);
		node.addEventListener("wheel", onWheel, { passive: false });
		return { destroy: () => node.removeEventListener("wheel", onWheel) };
	}

	function handleWheel(event: WheelEvent) {
		event.preventDefault();
		const factor = event.ctrlKey
			? Math.exp(-event.deltaY * 0.01)
			: event.deltaY < 0
				? 1.15
				: 1 / 1.15;
		zoomAt(zoom * factor, event.clientX, event.clientY);
	}

	// Указатели мыши и пальцев: один палец = тап / перетаскивание / свайп, два = щипок.
	const pointers = new SvelteMap<number, { x: number; y: number }>();
	let pinchDist = 0;
	let gesture: { x: number; y: number; time: number; moved: boolean } | null = null;
	let swipeDx = 0;
	let lastTap: { x: number; y: number; time: number } | null = null;

	function resetGestures() {
		pointers.clear();
		gesture = null;
		pinchDist = 0;
		swipeDx = 0;
		lastTap = null;
	}

	function distance(a: { x: number; y: number }, b: { x: number; y: number }) {
		return Math.hypot(a.x - b.x, a.y - b.y);
	}

	function handlePointerDown(event: PointerEvent) {
		if (event.pointerType === "mouse" && event.button !== 0) return;
		const target = event.currentTarget as HTMLElement;
		target.setPointerCapture(event.pointerId);
		pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		animating = false;
		if (pointers.size === 1) {
			gesture = { x: event.clientX, y: event.clientY, time: performance.now(), moved: false };
			swipeDx = 0;
		} else if (pointers.size === 2) {
			const [a, b] = [...pointers.values()];
			pinchDist = distance(a, b);
			gesture = null;
		}
	}

	function handlePointerMove(event: PointerEvent) {
		const p = pointers.get(event.pointerId);
		if (!p) return;
		const prevX = p.x;
		const prevY = p.y;
		p.x = event.clientX;
		p.y = event.clientY;

		if (pointers.size >= 2) {
			const [a, b] = [...pointers.values()];
			const d = distance(a, b);
			if (pinchDist > 0 && d > 0) {
				zoomAt(zoom * (d / pinchDist), (a.x + b.x) / 2, (a.y + b.y) / 2);
			}
			pinchDist = d;
			return;
		}
		if (!gesture) return;
		const dx = p.x - gesture.x;
		const dy = p.y - gesture.y;
		if (Math.hypot(dx, dy) > 8) gesture.moved = true;
		if (zoom > 1) {
			panX += p.x - prevX;
			panY += p.y - prevY;
			clampPan();
		} else {
			swipeDx = dx;
		}
	}

	function handlePointerUp(event: PointerEvent) {
		const wasPinch = pointers.size >= 2;
		pointers.delete(event.pointerId);
		if (wasPinch) {
			pinchDist = 0;
			// Один палец остался: продолжаем как перетаскивание без тапа.
			const [rest] = [...pointers.values()];
			gesture = rest
				? { x: rest.x, y: rest.y, time: performance.now(), moved: true }
				: null;
			return;
		}
		if (!gesture) return;
		const g = gesture;
		gesture = null;
		const now = performance.now();
		const x = event.clientX;
		const y = event.clientY;

		if (!g.moved && now - g.time < 300) {
			if (lastTap && now - lastTap.time < 350 && distance(lastTap, { x, y }) < 30) {
				lastTap = null;
				animateZoom(zoom > 1 ? MIN_ZOOM : DOUBLE_TAP_ZOOM, x, y);
			} else {
				lastTap = { x, y, time: now };
			}
			swipeDx = 0;
			return;
		}
		lastTap = null;
		if (zoom <= 1 && Math.abs(swipeDx) > 60) {
			step(swipeDx < 0 ? 1 : -1);
		}
		swipeDx = 0;
	}

	function resetViewerTransform() {
		zoom = 1;
		panX = 0;
		panY = 0;
		animating = false;
		resetGestures();
	}

	function handlePointerCancel(event: PointerEvent) {
		pointers.delete(event.pointerId);
		if (pointers.size === 0) resetGestures();
	}

</script>

<dialog class="image-viewer-overlay" use:show aria-label={t("instanceView.screenshots.fullSize")}
	onkeydown={keydown} oncancel={(event) => { event.preventDefault(); onclose(); }}
	onclick={(event) => { if (event.target === event.currentTarget) onclose(); }}>
	<div class="viewer-container" role="presentation" class:idle={!controlsVisible} in:windowSlide={{ viewport: true }}
		onpointermove={wake} use:wheelZoom>
			<img
				bind:this={imgEl}
				class:zoomed={zoom > 1}
				class:animating
				style:transform={`translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`}
				src={image.url}
				alt={image.title || t("instanceView.screenshots.fullSize")}
				draggable="false"
				decoding="async"
				onpointerdown={handlePointerDown}
				onpointermove={handlePointerMove}
				onpointerup={handlePointerUp}
				onpointercancel={handlePointerCancel}
			/>
			{#if caption}
				<span class="viewer-date">{caption}</span>
			{/if}
			{#if count > 1}
				<button
					type="button"
					class="viewer-nav viewer-prev"
					aria-label={t("common.previous")}
					onclick={() => step(-1)}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true"
						><path d="M15 5l-7 7 7 7" /></svg
					>
				</button>
				<button
					type="button"
					class="viewer-nav viewer-next"
					aria-label={t("common.next")}
					onclick={() => step(1)}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true"
						><path d="M9 5l7 7-7 7" /></svg
					>
				</button>
			{/if}
			<button
				type="button"
				class="close-btn"
				aria-label={t("instanceView.close")} onclick={onclose}>✕</button
			>

	</div>
</dialog>

<style>
	.image-viewer-overlay {
		position: fixed;
		top: 0;
		left: 0;
		width: 100vw;
		height: 100vh;
		background: var(--viewer-overlay);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 2000;
		backdrop-filter: blur(var(--backdrop-blur-viewer, 2px));
	}

	.viewer-container {
		position: relative;
		max-width: 90%;
		max-height: 90%;
	}

	.viewer-container img {
		max-width: 90vw;
		max-height: 90vh;
		border-radius: var(--border-radius-sm);
		box-shadow: var(--shadow-floating);
		transform-origin: center;
		will-change: transform;
		user-select: none;
		-webkit-user-drag: none;
		touch-action: none;
		cursor: zoom-in;
	}
	/* Плавность только для анимированного зума (двойной тап); при перетаскивании без задержки. */
	.viewer-container img.animating {
		transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.viewer-container img.zoomed {
		cursor: grab;
	}
	.viewer-container img.zoomed:active {
		cursor: grabbing;
	}
	.viewer-container {
		transition: cursor 0s;
	}

	.viewer-container.idle {
		cursor: none;
	}

	.viewer-date,
	.viewer-nav {
		transition: opacity 0.25s ease;
	}

	.viewer-container.idle .viewer-date,
	.viewer-container.idle .viewer-nav:not(:focus-visible) { opacity: 0; }

	.viewer-date {
		position: absolute;
		left: 12px;
		bottom: 12px;
		padding: 4px 10px;
		border-radius: var(--border-radius-sm);
		background: var(--media-overlay);
		color: var(--media-overlay-text);
		font-size: 0.8rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.viewer-nav {
		position: absolute;
		top: 50%;
		width: 40px;
		height: 40px;
		margin-top: -20px;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: var(--media-overlay);
		color: var(--media-overlay-text);
		cursor: pointer;
	}

	.viewer-nav svg {
		width: 22px;
		height: 22px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.viewer-prev {
		left: 12px;
	}

	.viewer-next {
		right: 12px;
	}

	.image-viewer-overlay { margin: 0; border: 0; padding: 0; max-width: none; max-height: none; overflow: hidden; }
	.image-viewer-overlay::backdrop { background: transparent; }
	.viewer-date { max-width: calc(100% - 48px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.close-btn { position: absolute; top: 10px; right: 10px; border: 0; cursor: pointer; color: var(--media-overlay-text); border-radius: 50%; width: 38px; height: 38px; font-size: 20px; background: var(--media-overlay); }
</style>
