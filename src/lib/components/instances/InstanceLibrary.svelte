<script lang="ts">
	import Icon from "$lib/icons/Icon.svelte";
	import { getPreviewIconSrc, getLoaderLogo } from "$lib/icons/logos";
	import InstanceAvatar from "./InstanceAvatar.svelte";
	import { t } from "$lib/i18n";
	import { launcherStore } from "$lib/state/state.svelte";
	import { commitManualOrder, commitPinOrder, orderInstances } from "$lib/state/sidebarLayoutState.svelte";
	import { InstanceDrag } from "$lib/utils/instanceDrag.svelte";
	import SortFilter from "$lib/components/layout/Sidebar/SortFilter.svelte";
	import InstanceDragGhost from "$lib/components/layout/Sidebar/InstanceDragGhost.svelte";
	import { onDestroy } from "svelte";
	import { flip } from "svelte/animate";
	import { isInstanceDownloading } from "$lib/api/instancePlay";
	import { cardLaunchPending, InstanceActivation, launchFromCard } from "$lib/utils/instanceActivation.svelte";
	import InstanceLaunchHint from "./InstanceLaunchHint.svelte";
	import { InstState, type InstanceDto } from "$lib/types/types";
	import { formatPlaytime, hasPlaytime } from "$lib/utils/playtime";
	import { SvelteSet } from "svelte/reactivity";
	import { libraryViews, updateWorkspaceAppearance, workspaceAppearance } from "$lib/state/workspaceAppearance.svelte";

	let { onselect, oncreate, oninstancemenu }: {
		onselect: (instance: InstanceDto) => void;
		oncreate: () => void;
		oninstancemenu: (event: MouseEvent, anchor?: HTMLElement) => void;
	} = $props();

	let search = $state("");
	const activation = new InstanceActivation();
	const badCovers = new SvelteSet<string>();
	const instances = $derived(orderInstances(launcherStore.loadedInstances));
	const query = $derived(search.trim().toLowerCase());

	/** Перетаскивание карточек меняет порядок так же, как в боковой панели. */
	const drag = new InstanceDrag({
		list: () => instances,
		indexAt: (x, y) => cardIndexAt(x, y),
		inPinZone: () => false,
		autoScroll: (x, y) => {
			const zone = 80;
			const speed = 14;
			const top = window.innerHeight * 0.0;
			let delta = 0;
			if (y < top + zone) delta = -speed;
			else if (y > window.innerHeight - zone) delta = speed;
			if (!delta) return false;
			const before = window.scrollY;
			window.scrollBy(0, delta);
			const scroller = document.querySelector<HTMLElement>(".library .cards")?.closest<HTMLElement>(".virtual-list-container, .library, .instance-surface");
			if (scroller && scroller.scrollHeight > scroller.clientHeight) {
				const sBefore = scroller.scrollTop;
				scroller.scrollTop += delta;
				return scroller.scrollTop !== sBefore || window.scrollY !== before;
			}
			return window.scrollY !== before;
		},
		onreorder: (instance, next) => {
			if (instance.pinned) commitPinOrder(next.filter((i) => i.pinned).map((i) => i.uuid));
			else commitManualOrder(next.filter((i) => !i.pinned).map((i) => i.uuid));
		},
		onpinchange: () => {},
	});
	onDestroy(() => { drag.destroy(); activation.cancel(); });
	$effect(() => { if (drag.active) activation.cancel(); });

	/**
	 * Индекс карточки, ближайшей к указателю, в порядке отображения.
	 * Считаем по offset-координатам (без transform), иначе анимация перестановки
	 * сдвигает карточки, меняет результат и вызывает дрожание соседних карточек.
	 */
	function cardIndexAt(x: number, y: number): number {
		const cards = Array.from(document.querySelectorAll<HTMLElement>(".library .cards [data-instance-uuid]"));
		if (!cards.length) return 0;
		const parent = cards[0].offsetParent as HTMLElement | null;
		if (!parent) return 0;
		const pr = parent.getBoundingClientRect();
		const px = x - pr.left + parent.scrollLeft;
		const py = y - pr.top + parent.scrollTop;
		let best = 0;
		let bestDist = Infinity;
		cards.forEach((el, index) => {
			const cx = el.offsetLeft + el.offsetWidth / 2;
			const cy = el.offsetTop + el.offsetHeight / 2;
			const dist = (cx - px) ** 2 + (cy - py) ** 2;
			if (dist < bestDist) {
				bestDist = dist;
				best = index;
			}
		});
		return best;
	}

	const shown = $derived(query ? instances.filter((item) =>
		`${item.name} ${item.version} ${item.loader}`.toLowerCase().includes(query)) : drag.display);

	function openMenu(event: MouseEvent, anchor?: HTMLElement) {
		activation.cancel();
		oninstancemenu(event, anchor);
	}
</script>

<section class="library" aria-labelledby="library-title">
	<div class="library-inner">
		<header class="library-head">
			<div>
				<h1 id="library-title">{t("library.title")}</h1>
				<p>{t("library.description")}</p>
			</div>
			<button type="button" class="btn-primary create launcher-create" onclick={oncreate}>
				<Icon name="nav:create" size={17} /> {t("sidebar.createInstance")}
			</button>
		</header>

		{#if instances.length}
			<div class="toolbar">
				<div class="heading">{t("sidebar.yourInstances")} <span class="total">{query ? `${shown.length} / ${instances.length}` : instances.length}</span></div>
				<div class="tools">
					<label class="search">
						<Icon name="ui:search" size={16} />
						<input type="search" bind:value={search} placeholder={t("library.search")} aria-label={t("library.search")} />
					</label>
					<div class="library-sort"><SortFilter /></div>
					<div class="view-picker" role="group" aria-label={t("workspace.libraryView")}>
						{#each libraryViews as view}
							<button type="button" aria-pressed={workspaceAppearance.libraryView === view}
								onclick={() => updateWorkspaceAppearance({ libraryView: view })}>{t(`workspace.options.${view}`)}</button>
						{/each}
					</div>
				</div>
			</div>
		{/if}

		{#if shown.length}
			<div class="cards" class:list={workspaceAppearance.libraryView === "list"}>
				{#each shown as instance (instance.uuid)}
					{@const running = instance.status === InstState.Started}
					{@const starting = instance.status === InstState.Starting || cardLaunchPending.has(instance.uuid)}
					{@const downloading = isInstanceDownloading(instance)}
					{@const cover = instance.cover_image}
					{@const hintId = `library-launch-${instance.uuid}`}
					<article class="card" class:dragging={drag.active && drag.uuid === instance.uuid} data-instance-uuid={instance.uuid} animate:flip={{ duration: drag.active ? 120 : 0 }} onpointerdown={(event) => drag.start(event, instance)}>
						<button type="button" class="open-card" aria-label={t("library.openDetails", { name: instance.name })}
							aria-describedby={activation.armed === instance.uuid ? hintId : undefined}
							onclick={(event) => activation.activate(event, instance, () => onselect(instance), true)} oncontextmenu={openMenu}></button>
						{#if activation.armed === instance.uuid}<InstanceLaunchHint descriptionId={hintId} label />{/if}
						<div class="art" aria-hidden="true">
							<InstanceAvatar class="emblem" icon={instance.icon} loader={instance.loader} />
							{#if cover && !badCovers.has(cover)}
								<img class="cover" src={getPreviewIconSrc(cover)} alt="" loading="lazy" decoding="async" onerror={() => badCovers.add(cover)} />
							{/if}
						</div>
						<div class="card-body" class:actions-first={workspaceAppearance.libraryActions === "start"}>
						{#snippet actions()}
						<div class="card-actions">
							{#if !running && !starting && !downloading}
								<button type="button" class="btn-primary quick" data-no-drag aria-label={t("library.quickPlay", { name: instance.name })}
									onclick={() => { activation.cancel(); void launchFromCard(instance); }} oncontextmenu={openMenu}>
									<Icon name="ui:play" size={15} /> <span>{t("instanceView.playBtn")}</span>
								</button>
							{/if}
							<button type="button" class="more" data-no-drag aria-haspopup="menu" title={t("library.actions", { name: instance.name })}
								aria-label={t("library.actions", { name: instance.name })}
								onclick={(event) => openMenu(event, event.currentTarget)}
								oncontextmenu={openMenu}><span aria-hidden="true">⋯</span></button>
						</div>
						{/snippet}
						{#if workspaceAppearance.libraryActions === "start"}{@render actions()}{/if}
						<div class="card-info">
							<h2 title={instance.name}>{instance.name}</h2>
							<div class="meta"><img src={getLoaderLogo(instance.loader)} alt="" width="15" height="15" /> <span>{instance.loader} · {instance.version}</span></div>
							{#if hasPlaytime(instance.playtime_seconds)}
								<div class="meta"><Icon name="instance:clock" size={14} /> <span>{t("instanceView.playtime", { time: formatPlaytime(instance.playtime_seconds, t) })}</span></div>
							{/if}
							{#if instance.pinned || downloading || starting || running}
							<div class="tags">
							{#if instance.pinned}<span class="tag" title={t("sidebar.unpin")}><Icon name="ui:pin" size={13} /></span>{/if}
							{#if downloading || starting || running}
								<span class="tag status" class:running><i></i>{t(downloading ? "downloadProgress.statusGeneric" : starting ? "instanceView.launching" : "instanceView.status.started")}</span>
							{/if}
						</div>
						{/if}
						</div>
						{#if workspaceAppearance.libraryActions === "end"}{@render actions()}{/if}
						</div>
					</article>
				{/each}
			</div>
		{:else}
			<div class="empty-library">
				<div class="empty-icon"><Icon name={query ? "ui:search" : "instance:grid"} size={28} /></div>
				<h2>{t(query ? "library.noResults" : "library.emptyTitle")}</h2>
				{#if query}
					<button type="button" class="btn-secondary" onclick={() => (search = "")}>{t("library.clearSearch")}</button>
				{:else}
					<p>{t("library.emptyDescription")}</p>
				{/if}
			</div>
		{/if}
	</div>
{#if drag.active && drag.dragged}
	<InstanceDragGhost instance={drag.dragged} x={drag.x} y={drag.y} />
{/if}
</section>

<style>
	.library {
		width: 100%; min-width: 0; overflow: auto; container-type: inline-size;
		background: radial-gradient(ellipse 85% 340px at 75% 0%, var(--launcher-glow), transparent),
			linear-gradient(var(--launcher-veil), transparent 460px);
	}
	.library-inner { max-width: 1520px; margin-inline: auto; padding: clamp(14px, 2cqi, 26px) clamp(18px, 4cqi, 52px) clamp(18px, 4cqi, 52px); }
	.library-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; padding-block: 10px 20px; border-bottom: 1px solid var(--border); margin-bottom: 14px; }
	h1, h2, p { margin: 0; }
	h1 { margin-block: 0 5px; font-size: clamp(1.55rem, 2.8cqi, 2.2rem); font-weight: 720; line-height: 1.15; letter-spacing: -.028em; }
	p { color: var(--text-secondary); line-height: 1.55; font-size: .9rem; }
	.create, .quick { display: inline-flex; align-items: center; justify-content: center; gap: 8px; border-radius: var(--launcher-control-radius); font-weight: 750; }
	.create { min-height: 40px; padding: 8px 14px; }
	.toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding-bottom: 12px; }
	.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; max-width: 100%; }
	.library-sort { min-width: 0; max-width: 45%; }
	.library-sort :global(.sort-btn) { margin: 0; min-height: 36px; }
	.card.dragging { opacity: 0.5; }
	.heading { display: flex; align-items: center; gap: 8px; font-weight: 750; }
	.total { padding: 3px 7px; border-radius: var(--launcher-control-radius); color: var(--text-secondary); background: var(--launcher-surface); font-size: .72rem; font-variant-numeric: tabular-nums; }
	.search { display: flex; align-items: center; gap: 8px; width: 250px; min-width: 0; box-sizing: border-box; padding-inline: 10px; border: 1px solid var(--border); border-radius: var(--launcher-control-radius); background: var(--launcher-surface); color: var(--text-secondary); }
	.search:focus-within { border-color: var(--accent); }
	.search input { flex: 1; width: 100%; min-width: 0; min-height: 36px; padding: 0; border: 0; background: transparent; color: var(--text-primary); font: inherit; font-size: .8rem; outline: none; }
	.search input::placeholder { color: var(--text-secondary); }
	.view-picker { display: flex; gap: 2px; padding: 2px; border: 1px solid var(--border); border-radius: var(--launcher-control-radius); background: var(--bg-input); }
	.view-picker button { min-height: 30px; padding: 2px 8px; border-radius: 6px; color: var(--text-secondary); font: inherit; font-size: .78rem; cursor: pointer; }
	.view-picker button:is(:hover, [aria-pressed="true"]) { background: var(--launcher-selected); color: var(--text-primary); }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 182px), 1fr)); gap: clamp(10px, 1.6cqi, 18px); }
	.cards.list { grid-template-columns: minmax(0, 1fr); gap: 5px; }
	.card { display: flex; flex-direction: column; position: relative; isolation: isolate; overflow: hidden; border: 1px solid var(--border); border-radius: var(--launcher-control-radius); background: var(--launcher-surface); }
	.card:hover, .card:focus-within { border-color: var(--launcher-hover-border); }
	.art { position: relative; display: grid; place-items: center; overflow: hidden; aspect-ratio: 1; background: var(--bg-input); }
	.art :global(.emblem) { width: 35%; max-height: 55%; }
	.cover { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
	.open-card { position: absolute; inset: 0; border: 0; background: transparent; padding: 0; cursor: pointer; z-index: 1; }
	.card-body { display: grid; grid-template-areas: "info" "actions"; grid-template-rows: 1fr auto; flex: 1; min-width: 0; }
	.card-info { grid-area: info; min-width: 0; padding: 10px 11px; }
	.card-info h2 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1rem; line-height: 1.3; letter-spacing: -.025em; }
	.meta { display: flex; align-items: center; gap: 6px; margin-top: 6px; color: var(--text-secondary); font-size: .73rem; }
	.meta img { object-fit: contain; }
	.meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
	.tag { display: inline-flex; align-items: center; min-height: 20px; padding: 2px 6px; border-radius: 5px; background: var(--bg-input); color: var(--text-secondary); font-size: .68rem; }
	.status { gap: 5px; }
	.status i { flex: 0 0 6px; height: 6px; border-radius: 50%; background: #d98b42; }
	.status.running i { background: #75e0ab; }
	.card-actions { grid-area: actions; display: flex; justify-content: flex-end; align-items: center; gap: 5px; padding: 7px 9px; border-top: 1px solid var(--border); }
	.actions-first .card-actions { justify-content: flex-start; }
	.card-actions button { position: relative; z-index: 2; min-height: 32px; }
	.more { width: 34px; border: 1px solid var(--border); border-radius: var(--launcher-control-radius); color: var(--text-primary); font-size: 1.12rem; cursor: pointer; }
	.more:is(:hover, :focus-visible) { background: var(--launcher-selected); border-color: var(--launcher-hover-border); }
	.quick { min-width: 0; padding: 4px 9px; }
	.quick span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.list .card { flex-direction: row; align-items: stretch; }
	.list .art { width: clamp(46px, 10cqi, 76px); aspect-ratio: auto; }
	.list .card-body { grid-template: "info actions" / minmax(0, 1fr) auto; align-items: center; }
	.list .actions-first { grid-template: "actions info" / auto minmax(0, 1fr); }
	.list .card-actions { border: 0; }
	.card button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
	.empty-library { min-height: 220px; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; border: 1px dashed var(--border); border-radius: var(--launcher-radius); background: var(--launcher-surface); text-align: center; }
	.empty-library h2 { font-size: 1.16rem; }
	.empty-icon { width: 56px; height: 56px; display: grid; place-items: center; border-radius: var(--launcher-radius); background: var(--launcher-glow); color: var(--text-primary); }
	@container (max-width: 540px) {
		.tools { flex-basis: 100%; }
		.search { flex: 1 1 130px; }
	}
	@container (max-width: 350px) { .list .quick span { display: none; } }
</style>
