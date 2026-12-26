<script lang="ts">
	import { t } from "$lib/i18n";
	import Icon from "$lib/icons/Icon.svelte";
	import SortMenu from "$lib/components/ui/SortMenu.svelte";
	import type { ModOwnership } from "$lib/utils/modpackMods";
	import type { LocalStatusFilter } from "$lib/state/marketState.svelte";
	import Select from "$lib/components/layout/Select.svelte";
	import type {
		MarketFilters,
		MarketSort,
		LocalSort,
		LocalSourceFilter,
	} from "$lib/state/marketState.svelte";
	import type { MarketSource, ContentType } from "$lib/types/market";

	interface Props {
		hasModpack: boolean;
		onStatusChange: (status: LocalStatusFilter) => void;
		onOwnershipChange: (ownership: ModOwnership) => void;
		filters: MarketFilters;
		contentType: ContentType;
		onSourceChange: (source: MarketSource) => void;
		onQueryChange: (query: string) => void;
		onSearch: () => void;
		/** El catálogo se está recargando: el icono de actualizar gira. */
		searching?: boolean;
		onSortChange: (sort: MarketSort) => void;
		onCategoryChange: (category: string | null) => void;
		onLocalSortChange: (sort: LocalSort) => void;
		onLocalSourceChange: (source: LocalSourceFilter) => void;
		onClearFilters: () => void;
		active?: boolean;
		/** Abre la carpeta del contenido en el explorador. */
		onOpenFolder?: () => void;
	}

	let {
		hasModpack, onStatusChange, onOwnershipChange,
		filters,
		contentType,
		onSourceChange,
		onQueryChange,
		onSearch,
		searching = false,
		onSortChange,
		onCategoryChange,
		onLocalSortChange,
		onLocalSourceChange,
		onClearFilters,
		active = true,
		onOpenFolder,
	}: Props = $props();

	let expanded = $state(false);
	const ownershipOptions = ["own", "pack", "all"] as const;
	let searchInput: HTMLInputElement;
	const isModContent = $derived(contentType === "mods");
	const isLocal = $derived(filters.source === "local");
	const placeholder = $derived(
		isLocal
			? t("market.filter.searchLocal")
			: filters.source === "curseforge"
				? t("market.filter.searchCurseForge")
				: t("market.filter.searchModrinth"),
	);
	const sources = $derived<{ value: MarketSource; label: string }[]>([
		{ value: "modrinth", label: "Modrinth" },
		{ value: "curseforge", label: "CurseForge" },
		{ value: "local", label: t("market.filter.tabLocal") },
	]);
	const categories = [
		"adventure",
		"magic",
		"utility",
		"optimization",
		"equipment",
		"worldgen",
		"food",
		"library",
		"decoration",
		"storage",
	] as const;
	const sortOptions = $derived([
		{ value: "auto", label: t("market.filter.sortAuto") },
		{ value: "relevance", label: t("market.filter.sortRelevance") },
		{ value: "downloads", label: t("market.filter.sortDownloads") },
		{ value: "newest", label: t("market.filter.sortNewest") },
	]);
	const localSortOptions = $derived([
		{ value: "name-asc", label: t("market.filter.sortNameAsc") },
		{ value: "name-desc", label: t("market.filter.sortNameDesc") },
	]);
	const categoryOptions = $derived([
		{ value: "", label: t("market.filter.allCategories") },
		...categories.map((category) => ({
			value: category,
			label: t(`market.categories.${category}`),
		})),
	]);
	const localSourceOptions = $derived([
		{ value: "all", label: t("market.filter.sourceAll") },
		{ value: "modrinth", label: "Modrinth" },
		{ value: "curseforge", label: "CurseForge" },
		{ value: "local", label: t("market.filter.sourceLocal") },
	]);
	const hasFilters = $derived(
		isLocal
			? filters.localSource !== "all" ||
					filters.localSort !== "name-asc" ||
					filters.localStatus !== "all" || (hasModpack && filters.localOwnership !== "own")
			: filters.category !== null || filters.sort !== "auto",
	);

	let spinOnce = $state(false);
	let spinTimer: ReturnType<typeof setTimeout> | null = null;

	function clearSearch() {
		onQueryChange("");
		searchInput.focus();
	}

	function handleShortcut(event: KeyboardEvent) {
		if (!active || event.defaultPrevented || event.altKey) return;
		// Let nested dialogs keep their own keyboard interactions.
		if (
			event.target instanceof Element &&
			event.target.closest('[role="dialog"], dialog')
		)
			return;
		if (
			(event.ctrlKey || event.metaKey) &&
			event.key.toLowerCase() === "f"
		) {
			event.preventDefault();
			searchInput.focus();
			searchInput.select();
		}
	}
</script>

<svelte:window onkeydown={handleShortcut} />

<div class="market-filter-panel">
	<form
		class="search-row"
		role="search"
		onsubmit={(event) => {
			event.preventDefault();
			onSearch();
		}}
	>
		<span class="search-icon"><Icon name="ui:search" size={18} /></span>
		<input
			bind:this={searchInput}
			type="search"
			class="search-input"
			{placeholder}
			aria-label={placeholder}
			autocomplete="off"
			spellcheck="false"
			value={filters.query}
			oninput={(event) => {
				if (!(event instanceof InputEvent && event.isComposing))
					onQueryChange(event.currentTarget.value);
			}}
			oncompositionend={(event) =>
				onQueryChange(event.currentTarget.value)}
			onkeydown={(event) => {
				if (event.key === "Escape" && !event.isComposing && event.currentTarget.value) {
					event.preventDefault();
					clearSearch();
				}
			}}
		/>
		{#if filters.query}
			<button
				type="button"
				class="clear-search"
				onclick={clearSearch}
				aria-label={t("market.filter.clearSearch")}
				title={t("market.filter.clearSearch")}
			>
				<Icon name="ui:close" size={16} />
			</button>
		{/if}
		<button
			type="submit"
			class="search-submit"
			aria-label={t("market.browse.refresh")}
			title={t("market.browse.refresh")}
			onclick={() => {
				spinOnce = true;
				if (spinTimer) clearTimeout(spinTimer);
				spinTimer = setTimeout(() => (spinOnce = false), 700);
			}}
		>
			<svg
				class="refresh-icon"
				class:spinning={searching || spinOnce}
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M21 12a9 9 0 0 0-15.5-6.2L3 8" />
				<polyline points="3 3 3 8 8 8" />
				<path d="M3 12a9 9 0 0 0 15.5 6.2L21 16" />
				<polyline points="21 21 21 16 16 16" />
			</svg>
		</button>
	</form>
	<div class="search-heading">
		<h2>
			<Icon name="instance:grid" size={18} />{t(
				isLocal ? "market.manage.title" : "market.browse.title",
			)}
		</h2>
		<div
			class="compatibility"
			aria-label={t("market.browse.compatibility")}
		>
			<span>Minecraft {filters.gameVersion}</span>
			{#if isModContent}<span>{filters.loader}</span>{/if}
		</div>
		<button type="button" class="filter-toggle" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
			<Icon name="nav:sliders" size={15} />{t("market.filter.title")}
		</button>
		<SortMenu disabled={!active} value={isLocal ? filters.localSort : filters.sort}
			options={isLocal ? localSortOptions : sortOptions}
			onchange={(value) => isLocal ? onLocalSortChange(value as LocalSort) : onSortChange(value as MarketSort)} />
	</div>
	<div class="browse-controls" class:expanded>
		<div
			class="source-tabs"
			role="group"
			aria-label={t("market.filter.source")}
		>
			{#each sources as source (source.value)}
				<button
					type="button"
					class:active={filters.source === source.value}
					aria-pressed={filters.source === source.value}
					onclick={() => { onSourceChange(source.value); expanded = false; }}
				>
					<Icon
						name={source.value === "local"
							? "instance:folder"
							: `brand:${source.value}`}
						size={15}
					/>
					{source.label}
				</button>
			{/each}
			{#if onOpenFolder}
				<button
					type="button"
					class="folder-link"
					title={t("instanceView.options.folder")}
					onclick={onOpenFolder}
				>
					<span>{t("instanceView.options.folder")} {contentType}</span>
					<Icon name="instance:external-link" size={12} />
				</button>
			{/if}
		</div>
		<div class="filters">
			{#if isLocal && isModContent}
				{#if hasModpack}
					<div class="filter-select">
						<Select compact disabled={!active} label={t("modpack.ownership")} value={filters.localOwnership}
							options={ownershipOptions.map(value => ({ value, label: t(`modpack.${value}`) }))}
							onchange={(value) => onOwnershipChange(value as ModOwnership)} />
					</div>
				{/if}
				<div class="filter-select">
					<Select compact disabled={!active} label={t("market.manage.status")} value={filters.localStatus}
						options={[
							{ value: "all", label: t("market.manage.allStates") },
							{ value: "enabled", label: t("market.manage.enabled") },
							{ value: "disabled", label: t("market.manage.disabled") },
						]} onchange={(value) => onStatusChange(value as LocalStatusFilter)} />
				</div>
			{/if}
			{#if isLocal}
				<div class="filter-select">
					<Select
						compact
						disabled={!active}
						label={t("market.filter.source")}
						value={filters.localSource}
						options={localSourceOptions}
						onchange={(value) =>
							onLocalSourceChange(value as LocalSourceFilter)}
					/>
				</div>
			{:else if isModContent}
				<div class="filter-select">
					<Select
						compact
						disabled={!active}
						label={t("market.filter.category")}
						value={filters.category ?? ""}
						options={categoryOptions}
						onchange={(value) => onCategoryChange(value || null)}
					/>
				</div>
			{/if}
			{#if hasFilters}
				<button
					type="button"
					class="reset-filters"
					onclick={onClearFilters}
					>{t("market.browse.clearFilters")}</button
				>
			{/if}
		</div>
	</div>
</div>

<style>
	.market-filter-panel {
		padding: 20px var(--market-page-padding) 14px;
		background: var(--market-panel-bg);
		border-bottom: var(--border-width) solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 12px;
		flex-shrink: 0;
	}
	.search-heading,
	.compatibility,
	.browse-controls,
	.filters,
	.source-tabs,
	.search-row {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.search-heading,
	.browse-controls {
		justify-content: space-between;
		flex-wrap: wrap;
	}
	.search-heading h2 {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 0;
		font-size: 1.15rem;
		font-weight: 700;
		color: var(--text-primary);
	}
	.compatibility {
		gap: 6px;
		flex-wrap: wrap;
		font-size: 0.75rem;
		color: var(--text-tertiary, var(--text-secondary));
	}
	.compatibility span {
		padding: 3px 8px;
		border: var(--border-width) solid var(--border);
		border-radius: var(--border-radius-sm);
		background: var(--surface-selected);
	}
	.search-row {
		gap: 0;
		padding: 4px;
		background: var(--surface-input);
		border: var(--border-width) solid var(--border);
		border-radius: var(--border-radius-sm);
	}
	.search-row:focus-within {
		border-color: var(--accent);
	}
	.search-icon {
		display: flex;
		margin: 0 12px;
		color: var(--text-secondary);
	}
	.search-input {
		flex: 1;
		min-width: 0;
		padding: 8px 0;
		border: none;
		background: transparent;
		color: var(--text-primary);
		font: inherit;
		font-size: 0.85rem;
		outline: none;
	}
	.search-input::-webkit-search-cancel-button {
		display: none;
	}
	.search-input::placeholder {
		color: var(--text-tertiary, var(--text-secondary));
	}
	button {
		font: inherit;
		font-size: 0.8rem;
		cursor: pointer;
		border-radius: var(--border-radius-sm);
	}
	button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.clear-search {
		display: flex;
		padding: 8px;
		margin: 0 6px;
		border: none;
		color: var(--text-secondary);
		background: transparent;
	}
	.search-submit {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 8px 14px;
		border: none;
		font-weight: 700;
		background: var(--accent);
		color: var(--accent-text);
		cursor: pointer;
	}
	.refresh-icon {
		display: block;
	}
	.refresh-icon.spinning {
		animation: refresh-spin 0.7s linear infinite;
	}
	@keyframes refresh-spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.refresh-icon.spinning {
			animation-duration: 1.6s;
		}
	}
	.source-tabs {
		gap: 4px;
		flex-wrap: wrap;
		align-self: flex-end;
	}
	.source-tabs button {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 8px 12px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--text-secondary);
		font-weight: 600;
	}
	.source-tabs button.folder-link {
		margin-left: 6px;
		padding: 5px 9px;
		gap: 6px;
		border: 1px solid var(--border);
		border-radius: var(--border-radius-sm);
		font-size: 0.7rem;
		font-weight: 600;
		color: var(--text-muted);
	}
	.source-tabs button.active {
		background: var(--surface-selected);
		border-color: var(--border);
		color: var(--text-primary);
		box-shadow: inset 0 -2px var(--accent);
	}
	.source-tabs button:hover:not(.active),
	.clear-search:hover {
		background: var(--surface-hover);
		color: var(--text-primary);
	}
	.filters {
		flex: 1 1 320px;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 10px;
		align-items: flex-end;
	}
	.filter-select {
		min-width: 0;
		flex: 1 1 140px;
		max-width: 180px;
	}
	.reset-filters {
		padding: 8px;
		background: transparent;
		color: var(--text-secondary);
		border: 1px solid var(--border);
	}
	.reset-filters:hover {
		color: var(--text-primary);
		border-color: var(--accent);
	}
	.search-submit:hover {
		background: var(--accent-hover);
	}
	@container market (max-width: 700px) {
		.market-filter-panel {
			padding: var(--market-page-padding-compact);
			gap: 10px;
		}
		.search-submit {
			padding: 10px 12px;
		}
		.filters {
			width: 100%;
			justify-content: flex-start;
		}
		.filter-select {
			flex: 1 1 150px;
			max-width: none;
		}
	}
	.market-filter-panel { padding-block: 4px 6px; gap: 8px; background: transparent; border: 0; }
	.search-row { border-radius: 13px; box-shadow: var(--glass-rim); }
	.search-heading { gap: 8px; justify-content: flex-start; }
	.search-heading :global(.sort-menu) { margin-inline-start: auto; }
	.filter-toggle { display: none; }
	.browse-controls {
		position: absolute;
		inset: 4px auto 4px 0;
		width: 212px;
		box-sizing: border-box;
		padding: 12px;
		background: var(--glass-tile);
		box-shadow: var(--glass-rim);
		border: 1px solid var(--glass-line);
		border-radius: 16px;
		flex-flow: column nowrap;
		align-items: stretch;
		justify-content: flex-start;
		overflow-y: auto;
		scrollbar-width: thin;
	}
	.browse-controls .source-tabs, .browse-controls .filters {
		flex: none;
		align-self: stretch;
		align-items: stretch;
		justify-content: flex-start;
		flex-flow: column nowrap;
	}
	.browse-controls .filter-select { flex: none; max-width: none; }
	.source-tabs button { border-radius: 10px; min-height: 36px; }
	.source-tabs button.active { box-shadow: inset 3px 0 var(--accent); }
	.source-tabs button.folder-link { margin: 4px 0; justify-content: space-between; }
	@container market (max-width: 819px) {
		.search-heading h2 { display: none; }
		.filter-toggle { display: inline-flex; gap: 6px; align-items: center; padding: 8px; background: var(--surface-input); color: var(--text-primary); border: 1px solid var(--border); border-radius: 9px; }
		.filter-toggle[aria-expanded="true"] { border-color: var(--accent); }
		.browse-controls { position: static; width: auto; padding: 5px; max-height: 30vh; gap: 6px; }
		.browse-controls:not(.expanded) .filters { display: none; }
		.source-tabs button { font-size: .75rem; min-height: 30px; padding: 5px 8px; }
		.source-tabs button.folder-link { margin-inline-start: auto; }
		.browse-controls .source-tabs, .browse-controls .filters { flex-flow: row wrap; gap: 6px; }
		.browse-controls .filter-select { flex: 1 1 144px; }
		.source-tabs button.folder-link { margin-block: 0; }
	}
</style>
