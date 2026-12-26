<script lang="ts">
	import { onDestroy, tick, untrack, type Snippet } from "svelte";
	import "../../market/market-detail.css";
	import ToggleSwitch from "../../ui/ToggleSwitch.svelte";
	import Select from "../../layout/Select.svelte";
	import ModalBase from "$lib/components/layout/ModalBase.svelte";
	import { t } from "$lib/i18n";
	import { openUrl } from "$lib/api/cubicApi";
	import { launcherStore } from "$lib/state/state.svelte";
	import { downloads, downloadSummary } from "$lib/state/downloadQueueState.svelte";
	import Loading from "$lib/icons/Loading.svelte";
	import GalleryViewer from "$lib/components/ui/GalleryViewer.svelte";
	import ScrollToTopButton from "$lib/components/ui/ScrollToTopButton.svelte";
	import ModpackProperties from "./ModpackProperties.svelte";
	import VersionBadges from "./VersionBadges.svelte";
	import PackLoaderBadge from "./PackLoaderBadge.svelte";
	import { PACK_VERSION_PAGE_SIZE, PackVersionPager } from "$lib/utils/packVersionPager.svelte";
	import Icon from "$lib/icons/Icon.svelte";
	import {
		isValidInstanceName,
		MAX_INSTANCE_NAME_LEN,
		sanitizeInstanceName,
	} from "$lib/utils/instanceName";
	import {
		searchPackVersions,
		visiblePackVersions,
		type PackLoaders,
		type PackGalleryImage,
		type PackVersion,
		type ReleaseFilter,
	} from "$lib/utils/modpackVersions";
	import type { ModpackItem } from "./ModpackBrowser.svelte";

	let {
		item,
		versions,
		loading,
		installing,
		installTask,
		error,
		gallery,
		website,
		description,
		onBack,
		onInstall,
		onRetryInstall,
		onDismissInstall,
		loaders,
	}: {
		item: ModpackItem;
		versions: PackVersion[];
		loading: boolean;
		installing: boolean;
		installTask?: { archive: string; version: string; name: string; error: string | null };
		error: string | null;
		gallery: PackGalleryImage[];
		website?: string;
		description?: Snippet<[ModpackItem]>;
		onBack?: () => void;
		onInstall?: (version: string, name: string) => void;
		onRetryInstall?: () => void;
		onDismissInstall?: () => void;
		loaders?: PackLoaders;
	} = $props();
	const installProgress = $derived.by(() => {
		if (!installTask) return undefined;
		const instance = launcherStore.loadedInstances.find((item) => item.name === installTask?.name);
		const archive = downloads.get(installTask.archive);
		return (instance && downloads.get(`modpack-${instance.uuid}`)) ?? (archive?.done ? undefined : archive);
	});

	let selection = $state<string | null>();
	let tab = $state<"description" | "versions" | "gallery">("description");
	const versionPage = new PackVersionPager();
	const pickerPage = new PackVersionPager();
	let versionsScroller = $state<HTMLDivElement>();
	let pickerScroller = $state<HTMLDivElement>();
	let picker = $state(false);
	let pickerTrigger: HTMLButtonElement | undefined;
	let showAlpha = $state(false);
	let releaseFilter = $state<ReleaseFilter>("all");
	let name = $state<string | null>(null);
	const generatedName = $derived(sanitizeInstanceName(item.title));
	let editing = $state(false);
	let draft = $state("");
	let nameInput = $state<HTMLInputElement>();
	let editNameButton = $state<HTMLButtonElement>();
	let nameEditor = $state<HTMLDivElement>();
	let nameError = $state<string | null>(null);
	let nameSaved = $state(false);
	let composingName = $state(false);
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(clearNameSave);
	let properties = $state<PackVersion>();
	let galleryIndex = $state(-1);
	let dialogTrigger: HTMLButtonElement | undefined;

	function restoreDialogFocus() {
		dialogTrigger?.focus({ preventScroll: true });
	}

	const pickerList = $derived(visiblePackVersions(versions, showAlpha));
	const selectedId = $derived(installTask?.version ?? (selection === undefined ? pickerList.latest : selection));
	const selected = $derived(versions.find((v) => v.value === selectedId));
	const fileList = $derived(
		visiblePackVersions(versions, showAlpha, releaseFilter),
	);
	const locale = $derived(launcherStore.settings.language === "ru" ? "ru-RU" : "en-US");
	const matchingVersions = $derived(pagedVersions(fileList.versions, versionPage));
	const matchingPickerVersions = $derived(pagedVersions(pickerList.versions, pickerPage));
	$effect(() => {
		const visible = [
			...(selected ? [selected] : []),
			...(picker ? matchingPickerVersions : []),
			...(tab === "versions" ? matchingVersions : []),
		];
		const notify = loaders?.onVisibleVersions;
		untrack(() => notify?.(visible));
	});

	function pagedVersions(files: PackVersion[], page: PackVersionPager) {
		if (page.searching) return searchPackVersions(files, page.query, locale);
		return page.expanded ? files : files.slice(0, page.limit);
	}

	function searchVersions(page: PackVersionPager, query: string, scroller?: HTMLElement) {
		page.setQuery(query);
		if (scroller) scroller.scrollTop = 0;
	}
	const filters = $derived<ReleaseFilter[]>(
		showAlpha
			? ["all", "release", "beta", "alpha"]
			: ["all", "release", "beta"],
	);
	const tabs = ["description", "versions", "gallery"] as const;
	const controlId = $props.id();

	async function editName() {
		closePicker(false);
		draft = name ?? generatedName;
		nameError = null;
		nameSaved = false;
		editing = true;
		await tick();
		nameInput?.focus({ preventScroll: true });
		nameInput?.select();
	}

	function validateName(value: string) {
		if (!value) return t("createInstance.emptyNameErr");
		if (value.length > MAX_INSTANCE_NAME_LEN)
			return t("createInstance.nameTooLong");
		if (!isValidInstanceName(value))
			return t("createInstance.nameInvalidChars");
		if (
			launcherStore.loadedInstances.some(
				(instance) =>
					instance.name.toLowerCase() === value.toLowerCase(),
			)
		)
			return t("createInstance.nameExists");
		return null;
	}

	function finishNameEdit() {
		const focusWasInEditor = nameEditor?.contains(document.activeElement);
		clearNameSave();
		editing = false;
		composingName = false;
		draft = "";
		if (focusWasInEditor) {
			void tick().then(() => editNameButton?.focus({ preventScroll: true }));
		}
	}

	function cancelNameEdit() {
		name = null;
		nameError = null;
		nameSaved = false;
		finishNameEdit();
	}

	function clearNameSave() {
		clearTimeout(saveTimer);
		saveTimer = undefined;
	}

	function updateDraft(value: string) {
		clearNameSave();
		draft = value;
		nameError = null;
		nameSaved = false;
		if (!composingName) saveTimer = setTimeout(saveName, 500);
	}

	function saveName() {
		clearNameSave();
		if (!editing || composingName) return null;
		const value = draft.trim();
		nameError = validateName(value);
		if (nameError) return null;
		name = value;
		nameSaved = true;
		return value;
	}

	function installName() {
		if (editing) {
			const value = saveName();
			if (value === null && !composingName) nameInput?.focus({ preventScroll: true });
			return value;
		}
		const value = name ?? generatedName;
		const error = validateName(value);
		if (!error) return value;
		void editName();
		nameError = error;
		return null;
	}

	function openPicker(trigger: HTMLButtonElement) {
		if (picker) {
			closePicker();
			return;
		}
		pickerTrigger = trigger;
		picker = true;

	}

	function closePicker(restoreFocus = true) {
		if (!picker) return;
		picker = false;
		pickerPage.reset();
		if (restoreFocus) pickerTrigger?.focus({ preventScroll: true });
	}

	function installClick() {
		if (!selected) return;
		const instanceName = installName();
		if (instanceName) onInstall?.(selected.value, instanceName);
	}

	function chooseVersion(version: PackVersion, fromPicker = false) {
		selection = version.value;
		closePicker(fromPicker);
	}

	// Rows are vertically ordered. Search and "show all" can expose thousands.
	function visibleRows(scroller?: HTMLElement) {
		const rows = new Map<HTMLElement, number>();
		const children = scroller?.firstElementChild?.children;
		if (!scroller || !children) return rows;
		const viewport = scroller.getBoundingClientRect();
		let low = 0, high = children.length;
		while (low < high) {
			const mid = (low + high) >>> 1;
			if (children[mid].getBoundingClientRect().bottom <= viewport.top) low = mid + 1;
			else high = mid;
		}
		for (let i = low; i < children.length; i++) {
			const row = children[i] as HTMLElement;
			const top = row.getBoundingClientRect().top;
			if (top >= viewport.bottom) break;
			if (row.hasAttribute("data-alpha")) rows.set(row, top);
		}
		return rows;
	}

	let toggleRevision = 0;
	async function setShowAlpha(value: boolean) {
		const revision = ++toggleRevision;
		const scroller = matchMedia("(prefers-reduced-motion: reduce)").matches
			? undefined : picker ? pickerScroller : versionsScroller;
		const before = visibleRows(scroller);
		if (!value) {
			const fades = [];
			for (const row of before.keys()) {
				if (row.dataset.alpha === "true") {
					fades.push(row.animate({ opacity: [1, 0] }, { duration: 100, fill: "forwards" }));
				}
			}
			await Promise.allSettled(fades.map(animation => animation.finished));
			for (const animation of fades) animation.cancel();
			if (revision !== toggleRevision) return;
		}
		showAlpha = value;
		if (!value) {
			if (releaseFilter === "alpha") releaseFilter = "all";
			if (selected?.channel === "alpha") selection = undefined;
		}
		await tick();
		if (revision !== toggleRevision) return;
		for (const [row, top] of visibleRows(scroller)) {
			const previous = before.get(row);
			if (previous !== undefined && previous !== top) {
				row.animate({ transform: [`translateY(${previous - top}px)`, "translateY(0)"] },
					{ duration: 210, easing: "ease-out" });
			} else if (previous === undefined) {
				row.animate({ opacity: [0, 1] }, { delay: 50, duration: 170, fill: "backwards" });
			}
		}
	}

	function changeTab(id: (typeof tabs)[number]) {
		if (tab === "versions" && id !== "versions") versionPage.reset();
		tab = id;
		closePicker(false);
	}

	export function goBackOnEscape() {
		if (composingName) return;
		if (picker) closePicker();
		else if (editing) cancelNameEdit();
		else if (tab !== "description") changeTab("description");
		else onBack?.();
	}
function formatNumber(num: number | undefined | null): string {
		if (num == null) return "—";
		if (num >= 1_000_000) return (num / 1_000_000).toFixed(1) + "M";
		if (num >= 1_000) return (num / 1_000).toFixed(1) + "K";
		return num.toString();
	}

	</script>

{#snippet versionPagination(page: PackVersionPager, total: number)}
	{#if total > PACK_VERSION_PAGE_SIZE && !page.showAll}
		<div class="version-pagination">
			{#if !page.searching && total > page.limit}
				<button type="button" class="secondary" onclick={() => page.loadMore()}>{t("createInstance.loadMore")}</button>
			{/if}
			<button type="button" class="secondary" onclick={() => (page.showAll = true)}>{t("createInstance.pack.showAllVersions")}</button>
		</div>
	{/if}
{/snippet}

{#snippet versionTags(version: PackVersion, latest: string | undefined)}
	{#if version.value === latest}<span class="tag latest"
			>{t("createInstance.pack.latest")}</span
		>{/if}
	<VersionBadges channel={version.channel} loaders={version.packLoaders} />
{/snippet}

{#snippet alphaToggle()}
	<label class="alpha-toggle"
		><ToggleSwitch
			checked={showAlpha}
			onchange={(e) => setShowAlpha(e.currentTarget.checked)}
		/>
		{t("createInstance.pack.showAlpha")}</label
	>
{/snippet}


<div class="pack-detail">
<div class="market-detail">
	<div class="market-detail-header">
		<button type="button" class="market-detail-close" onclick={onBack}>
			<Icon name="ui:chevron-left" size={16} />
			{t("market.detail.backToCatalog")}
		</button>
	</div>
	<div class="market-detail-scroll">
		<div class="market-detail-columns">
			<div class="market-detail-hero">
				<div class="market-detail-icon" aria-hidden="true">
			<Icon name="instance:box" size={40} />
			{#if item.iconUrl}<img
					src={item.iconUrl}
					alt=""
					decoding="async"
					onerror={(e) => e.currentTarget.setAttribute("hidden", "")}
				/>{/if}
		</div>
		
				<div class="market-detail-identity">
					<h2 class="market-detail-title">{item.title}</h2>
					<p class="market-detail-author">{t("market.detail.by")} {item.author || t("market.detail.unknownAuthor")}</p>
				</div>
			</div>
			<aside class="market-detail-sidebar" aria-label={t("market.detail.projectInfo")}>
				<div class="market-detail-stat">
					<span class="market-detail-stat-label">{t("market.detail.downloads")}</span>
					<span class="market-detail-stat-value">{formatNumber(item.downloads)}</span>
				</div>
				<div class="market-detail-version-row">
					<span class="market-detail-version-label">{t("market.detail.selectedVersion")}</span>
					<Select searchable value={selectedId ?? ""}
						options={pickerList.versions.map(v => ({ value:v.value, label:v.label, channel: v.channel, loaders: v.packLoaders }))}
						placeholder={installTask?.version ?? t("createInstance.pack.noVersionSelected")}
						disabled={!!installTask || loading || !versions.length}
						onexpand={openPicker}
						onchange={(id) => { const v = versions.find(v => v.value === id); if (v) chooseVersion(v); }} />
				</div>
				<div class="market-detail-actions">
				{#if installTask?.error != null}
					<div class="retry-actions">
						<button type="button" class="market-detail-btn primary" onclick={onRetryInstall}>
							{t("common.retry")}
						</button>
						<button type="button" class="secondary install-button" onclick={onDismissInstall}>
							{t("common.cancel")}
						</button>
					</div>
				{:else}
					<button
						type="button"
						class="market-detail-btn primary"
						disabled={installing || loading || composingName || !selected}
						onclick={installClick}
					>
						{#if installing}
							<Loading size={16} />
							{downloadSummary(installProgress ?? undefined)}
						{:else}
							{t("createInstance.installBtn")}
						{/if}
					</button>
				{/if}

			</div>
				{#if nameError}<p class="error" role="alert">{nameError}</p>{/if}
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		{#if picker}
			<ModalBase open={true} width="780px" title={t("createInstance.pack.chooseVersion")} focusOnOpen onclose={() => closePicker()}>
			<section class="picker"
				id={`${controlId}-picker`}
				tabindex="-1"
				aria-label={t("createInstance.pack.chooseVersion")}
			>
				<div class="filters">
					<input type="search" class="text-input version-search"
						aria-label={t("createInstance.pack.searchVersions")}
						placeholder={t("createInstance.pack.searchVersions")}
						value={pickerPage.query}
						oninput={(e) => searchVersions(pickerPage, e.currentTarget.value, pickerScroller)} />
					{@render alphaToggle()}
				</div>
				<div class="version-scroll" bind:this={pickerScroller} tabindex="-1" role="region" aria-label={t("createInstance.pack.chooseVersion")}>
				<div class="picker-list">
					{#each matchingPickerVersions as version (version.value)}
						<button
							class="version-row picker-item"
							data-alpha={version.channel === "alpha"}
							class:chosen={selectedId === version.value}
							type="button"
							onclick={() => chooseVersion(version, true)}
						>
							<span>{version.label}</span><span class="tags"
								>{@render versionTags(
									version,
									pickerList.latest,
								)}</span
							>
						</button>
					{:else}<p class="muted">
							{t("createInstance.pack.noFiles")}
						</p>{/each}
					{@render versionPagination(pickerPage, pickerList.versions.length)}
				</div>
				<ScrollToTopButton scroller={pickerScroller} />
				</div>
			</section>
			</ModalBase>
		{/if}
				<div class="name">
				{#if editing}
					<label for={`${controlId}-name`} class="muted"
						>{t("createInstance.nameLabel")}</label
					>
					<div class="name-row" bind:this={nameEditor}>
						<input
							class="text-input"
							id={`${controlId}-name`}
							bind:this={nameInput}
							value={draft}
							maxlength={MAX_INSTANCE_NAME_LEN}
							disabled={!!installTask}
							aria-invalid={!!nameError}
							oninput={(e) => updateDraft(e.currentTarget.value)}
							oncompositionstart={() => {
								composingName = true;
								clearNameSave();
							}}
							oncompositionend={(e) => {
								composingName = false;
								updateDraft(e.currentTarget.value);
							}}
						/>
						<button
							type="button"
							class="text-action cancel-name"
							disabled={installing}
							onclick={cancelNameEdit}
							>{t("createInstance.pack.cancelName")}</button
						>
					</div>
				{:else}
					<span class="muted">{t("createInstance.nameLabel")}</span>
					<div class="name-row">
						<strong>{installTask?.name ?? name ?? generatedName}</strong><button
							type="button"
							class="text-action"
							bind:this={editNameButton}
							onclick={editName}
							disabled={!!installTask}
							>{t("createInstance.pack.editName")}</button
						>
					</div>
				{/if}
				<span class="muted" role="status">{nameSaved ? t("createInstance.pack.nameSaved") : ""}</span>
			</div>
			
				<div class="meta"><h3>{t("createInstance.pack.website")}</h3><button
			class="text-action source-link"
			type="button"
			disabled={!website}
			onclick={() => {
				if (website) void openUrl(website);
			}}
		>
			<svg
				width="13"
				height="13"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
				><path
					d="M13 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7M14 4h6v6M20 4l-9 9"
				/></svg
			>
			{website?.includes("modrinth.com") ? "Modrinth" : website?.includes("curseforge.com") ? "CurseForge" : t("createInstance.pack.website")}
		</button></div>
				{#if (selected?.packLoaders ?? item.packLoaders)?.length}
					<div class="meta"><h3>{t("market.detail.modLoaders")}</h3>
						<div class="tags">{#each selected?.packLoaders ?? item.packLoaders ?? [] as loader (loader)}<PackLoaderBadge {loader} />{/each}</div>
					</div>
				{/if}
				{#if item.categories?.length}
					<div class="meta"><h3>{t("market.detail.categories")}</h3>
						<div class="tags">{#each [...new Set(item.categories)] as category}<span class="tag">{category.replaceAll("-", " ")}</span>{/each}</div>
					</div>
				{/if}
			</aside>
			<div class="market-detail-content">
				<p class="market-detail-description">{item.description}</p>
				<div class="market-detail-readme">
					<nav class="tabs" aria-label={t("createInstance.detailsTitle")}>
		{#each tabs as id}
			<button
				class="market-detail-section-title"
				class:chosen={tab === id}
				type="button"
				aria-pressed={tab === id}
				onclick={() => changeTab(id)}
			>
				{t(`createInstance.pack.${id}`)}
			</button>
		{/each}
		</nav>
					{#if tab === "description"}
		{#if description}{@render description(item)}{/if}
	{:else if tab === "gallery"}
		<div class="gallery">
			{#each gallery as image, index}
				<figure>
					<button
						class="gallery-picture"
						type="button"
						aria-haspopup="dialog"
						aria-label={image.title ||
							t("createInstance.pack.openImage")}
						onclick={(e) => {
							dialogTrigger = e.currentTarget;
							galleryIndex = index;
						}}
					>
						<img
							src={image.thumbnail || image.url}
							alt={image.title || ""}
							loading="lazy"
							decoding="async"
						/>
					</button>
					{#if image.title || image.description}<figcaption>
							<strong>{image.title}</strong>
							{image.description}
						</figcaption>{/if}
				</figure>
			{:else}<p class="muted">
					{t(
						loading
							? "createInstance.loading"
							: "createInstance.pack.noGallery",
					)}
				</p>{/each}
		</div>
	{:else}
		<div class="filters">
			<input type="search" class="text-input version-search"
				aria-label={t("createInstance.pack.searchVersions")}
				placeholder={t("createInstance.pack.searchVersions")}
				value={versionPage.query}
				oninput={(e) => searchVersions(versionPage, e.currentTarget.value, versionsScroller)} />
			{#each filters as filter}
				<button
					type="button"
					class="secondary"
					class:chosen={filter === releaseFilter}
					data-channel={filter === "all" ? undefined : filter}
					aria-pressed={filter === releaseFilter}
					onclick={() => (releaseFilter = filter)}
					>{t(`createInstance.pack.${filter}`)}</button
				>
			{/each}
			{@render alphaToggle()}
		</div>
		{#if loading}<div role="status" aria-label={t("createInstance.loading")}><Loading /></div>
		{:else}
			<div class="version-scroll full-version-scroll" bind:this={versionsScroller} tabindex="-1" role="region" aria-label={t("createInstance.pack.versions")}>
			<div class="files">
				{#each matchingVersions as version (version.value)}
					<div
						class="file"
						data-alpha={version.channel === "alpha"}
						class:chosen={selectedId === version.value}
					>
						<div class="version-row">
							<div class="file-name">
								<strong>{version.label}</strong>
								<div class="tags">
									{@render versionTags(
										version,
										fileList.latest,
									)}
								</div>
							</div>
							<div class="file-actions">
								<button
									type="button"
									class="secondary"
									disabled={!!installTask}
									onclick={() => {
									if (selectedId === version.value) selection = null;
										else chooseVersion(version);
									}}
									>{t(
										selectedId === version.value
											? "createInstance.pack.cancelSelection"
											: "createInstance.pack.select",
									)}</button
								>
								<button
									type="button"
									class="secondary"
									aria-haspopup="dialog"
									disabled={!loaders}
									onclick={(e) => {
										dialogTrigger = e.currentTarget;
										properties = version;
									}}
									>{t(
										"createInstance.pack.properties",
									)}</button
								>
							</div>
						</div>
					</div>
				{:else}<p class="muted">
						{t("createInstance.pack.noFiles")}
					</p>{/each}
				{@render versionPagination(versionPage, fileList.versions.length)}
			</div>
			<ScrollToTopButton scroller={versionsScroller} />
			</div>
		{/if}
	{/if}
				</div>
			</div>
		</div>
	</div>
</div>
</div>

{#if properties && loaders}
	<ModpackProperties
		version={properties}
		{loaders}
		{website}
		onclose={() => {
			properties = undefined;
			restoreDialogFocus();
		}}
	/>
{/if}
{#if galleryIndex >= 0}
	<GalleryViewer
		count={gallery.length} imageAt={(i) => gallery[i]}
		index={galleryIndex} onstep={(i) => (galleryIndex = i)}
		onclose={() => {
			galleryIndex = -1;
			restoreDialogFocus();
		}}
	/>
{/if}

<style>
	.pack-detail {
		container: market / inline-size;
		background: var(--bg-main);
		border-radius: var(--border-radius);
		overflow: hidden;
	}
	.market-detail { height: min(65vh, 840px); }
	.market-detail-icon { position:relative; }
	.market-detail-icon img { position:absolute; inset:0; }
	.meta, .name { border-top:1px solid var(--border); padding-top:16px; font-size:.8rem; }
	.meta h3 { margin:0 0 12px; font-size:.8rem; color:var(--text-secondary); }
	.source-link { display:flex; gap:8px; align-items:center; }
	.name-row { margin-top:6px; }
	.name input { width:100%; }
	.tabs button { background:none; border:none; padding:0; cursor:pointer; }
	.tabs button:hover, .tabs button.chosen { color:var(--text-primary); }
	.tabs button:not(.chosen) { font-weight:400; }
	
	.files {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
	}

	.name-row,

	.tabs,
	.filters,
	.version-row,
	.file-actions,
	.tags {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	h3,
	p,
	figure {
		margin: 0;
	}

	.version-row {
		font-size: 0.84rem;
	}
	.muted {
		color: var(--text-secondary);
		font-size: 0.78rem;
	}

	.secondary,
	.tag {
		border: 1px solid var(--border);
		border-radius: var(--border-radius-sm);
		color: var(--text-primary);
		background: var(--bg-card);
		padding: 5px 9px;
	}
	.secondary:not(:disabled),
	.picker-item,
	.text-action,
	.gallery-picture {
		cursor: pointer;
	}
	.secondary:not(:disabled):hover,
	.picker-item:hover,
	.chosen {
		background: var(--surface-selected);
	}
	.site {
		margin-inline-start: auto;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 0.74rem;
		padding: 3px 7px;
	}

	.file {
		border: 1px solid var(--border);
		border-radius: var(--border-radius-sm);
		background: var(--bg-card);
		padding: 9px;
	}

	.version-row {
		justify-content: space-between;
	}
	.name,
	.file-name {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.name strong {
		text-transform: none;
	}
	.name input {
		min-width: 0;
		max-width: 100%;
	}
	.text-action {
		color: var(--accent);
		padding: 3px;
		border: 0;
		background: none;
	}
	.text-action:hover {
		text-decoration: underline;
	}
	.cancel-name { color: var(--color-error); }
	.version-search { flex: 1 1 230px; min-width: 0; }

	.install-button {
		min-height: calc(var(--button-height) + 4px);
		min-width: min(104px, 100%);
	}
	.retry-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 8px;
	}
	.picker { display:flex; flex-direction:column; height:min(60vh, 590px); gap:12px; }
	.picker .version-scroll { max-height:none; min-height:0; }
	.picker .picker-item { padding:12px; background:var(--bg-card); border:1px solid var(--border); }
	.picker .picker-item:hover { background:var(--surface-hover); }
	.picker-list {
		display: grid;
		gap: 4px;
	}
	.version-scroll {
		overflow-anchor: none;
		max-height: min(230px, 35vh);
		overflow-y: auto;
		overscroll-behavior-y: contain;
		padding: 3px;
	}
	.full-version-scroll {
		max-height: min(270px, 40vh);
	}
	.version-pagination {
		display: flex;
		justify-content: center;
		gap: 6px;
		flex-wrap: wrap;
		padding-bottom: 46px;
	}
	.picker-item {
		width: 100%;
		background: transparent;
		border: 1px solid var(--border);
		border-radius: var(--border-radius-sm);
		padding: 6px;
		color: inherit;
		text-align: start;
		overflow-wrap: anywhere;
	}
	.alpha-toggle {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 0.78rem;
	}
	.tag {
		font-size: 0.68rem;
		padding: 2px 5px;
	}
	.tag.latest {
		color: var(--accent);
	}
	[data-channel="release"] { --channel-bg: #8bd9a0; --channel-ink: #163821; }
	[data-channel="beta"] { --channel-bg: #efbf70; --channel-ink: #422900; }
	[data-channel="alpha"] { --channel-bg: #ed8e91; --channel-ink: #481719; }
	.secondary[data-channel] {
		color: var(--channel-ink);
		background: var(--channel-bg);
		border-color: var(--channel-bg);
	}
	.secondary[data-channel]:is(:hover, .chosen) {
		border-color: var(--channel-ink);
	}
	.tabs { gap:16px; }
	.file.chosen, .picker-item.chosen {
		border-color: var(--accent);
		box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 28%, transparent);
		background: var(--surface-selected);
	}
	.file-name {
		flex: 1 1 180px;
	}
	.file-name .tags {
		margin-top: 4px;
	}
	.error {
		color: var(--color-error);
		margin-top: 6px;
		overflow-wrap: anywhere;
	}
	.gallery {
		display: grid;
		gap: 12px;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
	}
	.gallery-picture {
		display: block;
		width: 100%;
		border: 0;
		padding: 0;
		background: none;
	}
	.gallery-picture img {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		object-fit: contain;
		background: var(--bg-card);
		border-radius: var(--border-radius-sm);
	}
	figcaption {
		margin-block-start: 4px;
		color: var(--text-secondary);
		font-size: 0.78rem;
	}
</style>
