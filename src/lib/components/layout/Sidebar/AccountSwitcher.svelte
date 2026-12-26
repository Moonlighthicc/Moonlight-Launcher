<script lang="ts">
	import AccountSearch from "$lib/components/profiles/AccountSearch.svelte";
	import { launcherStore } from "$lib/state/state.svelte";
	import { t } from "$lib/i18n";
	import { switchUser } from "$lib/api/cubicApi";
	import { markLocalSettingsChange } from "$lib/api/launcherService";
	import { getAccountProvider } from "$lib/utils/accountProviders";
	import { windowSlide } from "$lib/utils/animations";
	import { POPOVER_MARGIN, sidebarFlyoutAnchor, sidebarPopover, sidebarPopoverStyle } from "$lib/utils/popoverPlacement";
	import { accountAvatar, createAvatarRefreshSession } from "$lib/state/avatarCache.svelte";
	import AccountAvatar from "$lib/components/profiles/AccountAvatar.svelte";

	export type SwitcherPlacement = "up" | "down" | "left" | "right";

	let {
		anchor,
		placement,
		open,
		onclose,
	}: {
		anchor: HTMLElement;
		placement: SwitcherPlacement;
		/** Родитель держит меню смонтированным и управляет видимостью через open. */
		open: boolean;
		onclose: () => void;
	} = $props();

	const WIDTH = 268;

	// Render the popup at document.body level, like the launcher's Select menus.
	// This keeps it outside transformed/overflow-clipped sidebar containers, so
	// Svelte can run the full outro transition instead of the parent repainting it.
	function portal(el: HTMLElement) {
		document.body.appendChild(el);
		return {
			destroy() {
				el.remove();
			},
		};
	}
	let style = $state("");
	const users = $derived(launcherStore.settings.user);
	const activeIdx = $derived(launcherStore.settings.active_user_idx ?? 0);

	// Пересчитываем позицию при каждом открытии, чтобы она не устаревала
	// после смены стороны панели, изменения окна или перетаскивания.
	function positionMenu() {
		const rect = sidebarFlyoutAnchor(anchor);
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		if (rect.dock) {
			const width = Math.min(WIDTH, vw - 2 * POPOVER_MARGIN);
			const maxHeight = Math.min(vh / 2, 360);
			const position = sidebarPopover(rect, { width: vw, height: vh },
				{ width, height: maxHeight, maxHeight }, { side: "none", up: placement === "up", alignRight: false });
			style = `${sidebarPopoverStyle(position)};width:${width}px`;
			return;
		}
		const clampLeft = Math.max(8, Math.min(rect.left, vw - WIDTH - 8));
		if (placement === "up")
			style = `left:${clampLeft}px;bottom:${vh - rect.top + 6}px;`;
		else if (placement === "down")
			style = `left:${clampLeft}px;top:${rect.bottom + 6}px;`;
		else if (placement === "right") {
			const left = Math.min(rect.right + 8, vw - WIDTH - 8);
			style = `left:${Math.max(8, left)}px;bottom:${Math.max(8, vh - rect.bottom)}px;`;
		} else {
			const right = Math.min(vw - rect.left + 8, vw - WIDTH - 8);
			style = `right:${Math.max(8, right)}px;bottom:${Math.max(8, vh - rect.bottom)}px;`;
		}
	}
	$effect(() => {
		if (!open) { query = ""; return; }
		positionMenu();
		window.addEventListener("resize", positionMenu);
		return () => window.removeEventListener("resize", positionMenu);
	});


	const refreshAvatars = createAvatarRefreshSession();
	$effect(() => refreshAvatars(open ? users : []));

	async function choose(idx: number) {
		onclose();
		if (idx === activeIdx) return;
		launcherStore.settings.active_user_idx = idx;
		markLocalSettingsChange();
		try {
			const user = await Promise.race([
				switchUser(idx),
				new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 8000)),
			]);
			if (user) launcherStore.settings.user[idx] = user;
		} catch (error) {
			// Network/auth failures must not leave the switcher or launcher interaction blocked.
			console.warn("Account switch request failed:", error);
		}
	}

	function onPointerDown(e: PointerEvent) {
		if (!open) return;
		const target = e.target as Node;
		// Не считаем всю область профиля частью меню: любой клик по ней
		// (например, по кнопке открытия другого меню) должен закрыть список.
		// Исключение — только сама кнопка-переключатель, которая управляет им.
		const toggleButton = anchor.querySelector(".user-switch, .sc-switch");
		if (menuEl?.contains(target) || toggleButton?.contains(target)) return;
		onclose();
	}

	let menuEl: HTMLDivElement | undefined = $state();
	const offset = $derived(
		placement === "up"
			? "bottom"
			: placement === "down"
				? "top"
				: placement === "right"
					? "left"
					: "right",
	);
	let query = $state("");
	const term = $derived(query.trim().toLowerCase());
	const matches = $derived(users
		.map((user, i) => ({ user, i }))
		.filter(({ user }) => user.username.toLowerCase().includes(term)));
</script>

<svelte:window
	onpointerdown={onPointerDown}
	onkeydowncapture={(e) => {
		if (e.key !== "Escape" || e.defaultPrevented || !open) return;
		e.preventDefault();
		if (e.repeat) return;
		const focused = document.activeElement;
		if (focused instanceof HTMLElement && (anchor.contains(focused) || menuEl?.contains(focused))) {
			const toggle = anchor.querySelector<HTMLElement>(".user-switch, .sc-switch");
			if (menuEl?.contains(focused)) toggle?.focus({ preventScroll: true });
			const target = document.activeElement;
			// Esc can switch Chromium to keyboard modality even when opened by pointer.
			if (target instanceof HTMLElement) {
				target.classList.add("account-escape-focus");
				target.addEventListener("blur", () => target.classList.remove("account-escape-focus"), { once: true });
			}
		}
		onclose();
	}}
/>

{#if open}
<div
	use:portal
	class="switcher"
	bind:this={menuEl}
	in:windowSlide={{ edge: offset, distance: 12, fade: true }}
	out:windowSlide={{ edge: offset, distance: 12, fade: true }}
	style={style}
	role="group"
	aria-label={t("userMenu.switchAccount")}
>
	<AccountSearch bind:query />
	<div class="results" role="menu" aria-label={t("userMenu.switchAccount")}>
	{#each matches as { user, i } (i)}
		<button
			type="button"
			class="row"
			class:active={i === activeIdx}
			role="menuitemradio"
			aria-checked={i === activeIdx}
			onclick={() => choose(i)}
		>
			<span class="ava">
				<AccountAvatar
					avatarSvg={accountAvatar(user)}
					username={user.username}
				/>
			</span>
			<span class="meta">
				<span class="name">{user.username}</span>
				<span class="type">
					{t(`userMenu.short.${getAccountProvider(user)}`)}
				</span>
			</span>
			{#if i === activeIdx}<span class="dot" aria-hidden="true"></span>{/if}
		</button>
	{:else}
		<p>{t("userMenu.noAccountsFound")}</p>
	{/each}
	</div>
</div>
{/if}

<style>
	:global(.account-escape-focus:focus-visible) { outline: none; }
	.switcher {
		position: fixed;
		z-index: 1000;
		width: 268px;
		max-height: min(50vh, 360px);
		overflow: hidden;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 8px;
		background: color-mix(in srgb, var(--bg-sidebar) 84%, transparent);
		backdrop-filter: blur(var(--backdrop-blur-dropdown, 4px)) saturate(135%);
		border: 1px solid var(--border);
		border-radius: var(--border-radius);
		box-shadow: var(--shadow-sm);
	}
	.results {
		display: grid;
		gap: 3px;
		overflow-y: auto;
	}
	p { text-align: center; font-size: 0.82rem; color: var(--text-muted); }
	.row {
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 8px;
		background: transparent;
		border: 1px solid transparent;
		border-radius: var(--border-radius-sm);
		color: var(--text-secondary);
		font-family: inherit;
		text-align: left;
		cursor: pointer;
		transition:
			background 0.15s,
			color 0.15s;
	}
	.row.active {
		background: var(--launcher-selected);
		border-color: var(--selected-border);
		color: var(--text-primary);
	}
	.row:is(:hover, :focus-visible) {
		background: var(--launcher-item-hover);
		border-color: var(--launcher-hover-border);
		color: var(--text-primary);
	}
	.ava {
		/* Keep the avatar a fixed square: the popup row must never stretch it. */
		flex: 0 0 30px;
		width: 30px;
		min-width: 30px;
		height: 30px;
		aspect-ratio: 1 / 1;
		display: block;
		box-sizing: border-box;
		line-height: 0;
		border: 1px solid var(--border);
		border-radius: var(--border-radius-sm);
		overflow: hidden;
	}
	.ava :global(img) {
		display: block;
		width: 100%;
		min-width: 0;
		max-width: none;
		height: 100%;
		min-height: 0;
		max-height: none;
		object-fit: cover;
		image-rendering: pixelated;
	}
	.meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}
	.name {
		font-size: 0.8rem;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.type {
		font-size: 0.66rem;
		color: var(--text-muted);
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--accent);
		flex-shrink: 0;
	}
</style>
