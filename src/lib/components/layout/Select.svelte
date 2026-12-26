<script lang="ts">
	import { t } from "$lib/i18n";
	import ModalBase from "$lib/components/layout/ModalBase.svelte";
	import { fly } from "svelte/transition";
	import CheckIcon from "$lib/icons/CheckIcon.svelte";
	import ChevronDownIcon from "$lib/icons/ChevronDownIcon.svelte";
	import Icon from "$lib/icons/Icon.svelte";
	import Loading from "$lib/icons/Loading.svelte";
	import { getIconPath } from "$lib/icons/registry";
	import { animDuration } from "$lib/utils/animations";

	import VersionBadges from "../instances/CreateInstanceModal/VersionBadges.svelte";
	import type { ReleaseChannel } from "$lib/utils/modpackVersions";
	import type { PackLoader } from "$lib/utils/modpackLoaders";

	interface Option {
		channel?: ReleaseChannel;
		loaders?: PackLoader[];
		value: string;
		label: string;
		badge?: string;
		badgeTone?: "success";
		icon?: string;
		subtitle?: string;
		status?: "loading" | "download";
		download?: () => void;
		progress?: number;
	}

	let {
		value = $bindable(),
		options = [],
		placeholder = t("common.select"),
		loadingPlaceholder = t("common.loading"),
		disabled = false,
		loading = false,
		compact = false,
		searchable = false, expandable = true,
		onexpand,
		label,
		id,
		onchange,
	}: {
		value: string;
		options: Option[];
		placeholder?: string;
		loadingPlaceholder?: string;
		disabled?: boolean;
		loading?: boolean;
		compact?: boolean;
		searchable?: boolean; expandable?: boolean;
		onexpand?: (trigger: HTMLButtonElement) => void;
		label?: string;
		id?: string;
		onchange?: (value: string) => void;
	} = $props();

	let expanded = $state(false);
	let isOpen = $state(false);
	let container: HTMLDivElement;
	let triggerEl: HTMLButtonElement;
	let dropdownEl = $state<HTMLDivElement>();
	let dropdownStyles = $state("");
	let activeIndex = $state(-1);
	let query = $state("");
	let list = $state<HTMLDivElement>();
	const visible = $derived.by(() => {
		const term = query.trim().toLowerCase();
		return searchable && term ? options.filter(item => [item.label, item.subtitle, item.channel, item.channel && t(`createInstance.pack.${item.channel}`), ...(item.loaders ?? [])].join(" ").toLowerCase().includes(term)) : options;
	});
	function focusSearch(input: HTMLInputElement) {
		queueMicrotask(() => input.focus({ preventScroll: true }));
	}
	let typed = "";
	let lastTypedAt = 0;
	const uid = $props.id();
	const listId = `${uid}-list`;
	const labelId = `${uid}-label`;

	const triggerDisabled = $derived(disabled || loading);
	const triggerOpen = $derived(isOpen && !triggerDisabled);
	const flyDuration = $derived(animDuration(200));

	$effect(() => {
		if (triggerDisabled && isOpen) close();
	});

	$effect(() => {
		if (!triggerOpen || !list) return;
		const option = list.children.item(activeIndex);
		if (option instanceof HTMLElement) {
			// Scroll only the menu; scrolling an ancestor would close the popup.
			if (option.offsetTop < list.scrollTop)
				list.scrollTop = option.offsetTop;
			else if (
				option.offsetTop + option.offsetHeight >
				list.scrollTop + list.clientHeight
			) {
				list.scrollTop =
					option.offsetTop +
					option.offsetHeight -
					list.clientHeight;
			}
		}
	});

	function portal(el: HTMLElement) {
		document.body.appendChild(el);
		return {
			destroy() {
				el.remove();
			},
		};
	}

	function updateDropdownPosition() {
		const rect = triggerEl.getBoundingClientRect();
		const margin = 8;
		const width = Math.min(
			Math.max(rect.width, compact ? 240 : rect.width),
			window.innerWidth - margin * 2,
		);
		const left = Math.max(
			margin,
			Math.min(rect.left, window.innerWidth - width - margin),
		);
		const below = window.innerHeight - rect.bottom - margin * 2;
		const above = rect.top - margin * 2;
		const openAbove = below < 240 && above > below;
		const maxHeight = Math.max(0, Math.min(280, openAbove ? above : below));
		const vertical = openAbove
			? `bottom:${window.innerHeight - rect.top + margin}px`
			: `top:${rect.bottom + margin}px`;
		dropdownStyles = `${vertical};left:${left}px;width:${width}px;max-height:${maxHeight}px`;
	}

	function open(full = false) {
		if (triggerDisabled || options.length === 0) return;
		activeIndex = Math.max(
			0,
			options.findIndex((option: Option) => option.value === value),
		);
		expanded = full;
		if (!full) updateDropdownPosition();
		isOpen = true;
	}

	function close() {
		isOpen = false;
		expanded = false;
		query = "";
		dropdownStyles = "";
		typed = "";
	}

	function toggle() {
		if (triggerOpen) close();
		else open();
	}

	function selectOption(option: Option) {
		if (triggerDisabled) return;
		value = option.value;
		close();
		triggerEl.focus({ preventScroll: true });
		onchange?.(value);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (triggerDisabled || event.isComposing) return;
		if (event.key === "Tab" && !expanded) {
			close();
			return;
		}
		if (event.key === "Escape") {
			if (!triggerOpen) return;
			event.preventDefault();
			event.stopPropagation();
			close();
			triggerEl.focus({ preventScroll: true });
			return;
		}
		if (event.target instanceof HTMLInputElement && !["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
		if (triggerOpen && !visible.length) return;
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (event.key === "ArrowRight" && triggerOpen && visible[activeIndex]?.download) {
			event.preventDefault();
			list?.children.item(activeIndex)?.querySelector("button")?.focus();
			return;
		}
		if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
			event.preventDefault();
			if (!triggerOpen) open();
			else if (event.key === "ArrowDown")
				activeIndex = Math.min(visible.length - 1, activeIndex + 1);
			else if (event.key === "ArrowUp")
				activeIndex = Math.max(0, activeIndex - 1);
			if (event.key === "Home") activeIndex = 0;
			if (event.key === "End") activeIndex = visible.length - 1;
		} else if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			if (triggerOpen && visible[activeIndex])
				selectOption(visible[activeIndex]);
			else open();
		} else if (event.key.length === 1) {
			event.preventDefault();
			if (!triggerOpen) open();
			if (searchable) {
				query = event.key;
				activeIndex = 0;
				return;
			}
			const now = performance.now();
			typed = now - lastTypedAt > 700 ? event.key : typed + event.key;
			lastTypedAt = now;
			const index = options.findIndex((option: Option) =>
				[option.label, option.subtitle].some((text) =>
					text
						?.toLocaleLowerCase()
						.startsWith(typed.toLocaleLowerCase()),
				),
			);
			if (index >= 0) activeIndex = index;
		}
	}

	function handleOutside(event: Event) {
		if (container && !container.contains(event.target as Node)) {
			if (!dropdownEl || !dropdownEl.contains(event.target as Node)) {
				close();
			}
		}
	}

	$effect(() => {
		if (triggerOpen && !expanded) {
			const onScroll = (e: Event) => {
				if (dropdownEl && dropdownEl.contains(e.target as Node)) return;
				close();
			};
			window.addEventListener("scroll", onScroll, true);
			window.addEventListener("resize", close);
			window.addEventListener("pointerdown", handleOutside, true);
			window.addEventListener("focusin", handleOutside, true);
			return () => {
				window.removeEventListener("scroll", onScroll, true);
				window.removeEventListener("resize", close);
				window.removeEventListener("pointerdown", handleOutside, true);
				window.removeEventListener("focusin", handleOutside, true);
			};
		}
	});

	const selectedLabel = $derived(
		options.find((o: Option) => o.value === value)?.label || placeholder,
	);

	const selectedIcon = $derived(
		options.find((o: Option) => o.value === value)?.icon,
	);
	const selectedOption = $derived(
		options.find((o: Option) => o.value === value),
	);
</script>

<div class="custom-select-container" class:compact bind:this={container} {id}>
	{#if label}
		<span class="input-label" id={labelId}>{label}</span>
	{/if}

	<div class:versionControls={searchable && expandable}>
	<button
		type="button"
		class="select-trigger"
		class:disabled={triggerDisabled}
		class:open={triggerOpen}
		disabled={triggerDisabled}
		onclick={toggle}
		onkeydown={handleKeydown}
		role="combobox"
		aria-labelledby={label ? labelId : undefined}
		aria-label={label ? undefined : placeholder}
		aria-expanded={triggerOpen}
		aria-haspopup="listbox"
		aria-controls={triggerOpen ? listId : undefined}
		aria-activedescendant={triggerOpen && visible[activeIndex]
			? `${uid}-option-${activeIndex}`
			: undefined}
		aria-busy={loading}
		bind:this={triggerEl}
	>
		{#if loading}
			<span class="select-spinner" aria-hidden="true"></span>
		{/if}
		<span class="selected-value">
			{#if !loading && selectedIcon}
				<span class="option-icon">
					{#if selectedIcon.startsWith("/")}
						<img src={selectedIcon} alt="" class="option-img" />
					{:else if getIconPath(selectedIcon)}
						<Icon name={selectedIcon} class="option-img" />
					{:else}
						{selectedIcon}
					{/if}
				</span>
			{/if}
			<span class="option-copy">
				<span class="select-option-label"
					>{loading ? loadingPlaceholder : selectedLabel}</span
				>
				{#if !loading && selectedOption}
					<VersionBadges channel={selectedOption.channel} loaders={selectedOption.loaders} />
				{/if}
				{#if !loading && selectedOption?.subtitle}
					<span class="option-subtitle"
						>{selectedOption.subtitle}</span
					>
				{/if}
			</span>
		</span>
		{#if !loading && selectedOption?.progress !== undefined}
			<span class="option-progress"><Loading size={14} /> {selectedOption.progress}%</span>
		{:else if !loading && selectedOption?.status === "loading"}
			<span class="select-spinner" aria-hidden="true"></span>
		{/if}
		{#if !loading}
			<ChevronDownIcon size={16} class="chevron-icon" />
		{/if}
	</button>

	{#if searchable && expandable}
		<button type="button" class="expand" disabled={triggerDisabled || (!onexpand && !options.length)}
			title={t("createInstance.pack.chooseVersion")} aria-label={t("createInstance.pack.chooseVersion")}
			aria-haspopup="dialog" onclick={(event) => onexpand ? onexpand(event.currentTarget) : open(true)}>
			<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
				<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>
			</svg>
		</button>
	{/if}
	</div>
	{#if expanded}
		<ModalBase open={true} width="780px" title={label || t("createInstance.pack.chooseVersion")}
			onclose={() => { close(); triggerEl.focus({ preventScroll: true }); }}>
			<div class="fullVersions">{@render choices()}</div>
		</ModalBase>
	{:else if triggerOpen}
		<div
			use:portal
			bind:this={dropdownEl}
			class="select-dropdown"
			class:compact
			style={dropdownStyles}
			transition:fly={{ y: 8, duration: flyDuration }}
		>
			{@render choices()}
		</div>
	{/if}
</div>

{#snippet choices()}
			{#if searchable}
				<input class="version-query" use:focusSearch type="text" autocomplete="off"
					placeholder={t("createInstance.pack.searchVersions")} aria-label={t("createInstance.pack.searchVersions")}
					role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
					aria-activedescendant={visible[activeIndex] ? `${uid}-option-${activeIndex}` : undefined}
					value={query} onkeydown={handleKeydown}
					oninput={(event) => {
						query = event.currentTarget.value;
						activeIndex = 0;
						if (list) list.scrollTop = 0;
					}} />
				{#if !visible.length}<span class="no-match" role="status">{t("versionDownloader.notFound")}</span>{/if}
			{/if}
			<div class="option-list" bind:this={list} id={listId} role="listbox"
			aria-labelledby={label ? labelId : undefined}
			aria-label={label ? undefined : placeholder}
		>
			{#each visible as option, index (option.value)}
				<div class="option-row" role="presentation">
				<div
					class="select-option"
					id={`${uid}-option-${index}`}
					class:highlighted={index === activeIndex}
					class:selected={option.value === value}
					onclick={() => selectOption(option)}
					onkeydown={handleKeydown}
					role="option"
					aria-selected={option.value === value}
					tabindex="-1"
				>
					{#if option.icon}
						<span class="option-icon">
							{#if option.icon.startsWith("/")}
								<img
									src={option.icon}
									alt=""
									class="option-img"
								/>
							{:else if getIconPath(option.icon)}
								<Icon name={option.icon} class="option-img" />
							{:else}
								{option.icon}
							{/if}
						</span>
					{/if}
					<span class="option-copy">
						<span class="select-option-label">{option.label}</span>
						<VersionBadges channel={option.channel} loaders={option.loaders} />
						{#if option.subtitle}
							<span class="option-subtitle"
								>{option.subtitle}</span
							>
						{/if}
					</span>
					{#if option.badge}
						<span class="select-option-badge" class:success={option.badgeTone === "success"}>{option.badge}</span>
					{/if}
					{#if option.status}
						<span class="option-status" aria-hidden="true">
							{#if option.status === "loading"}
								<span class="select-spinner"></span>
							{:else}
								<Icon name="ui:download" size={14} />
							{/if}
						</span>
					{/if}
					{#if option.value === value}
						<CheckIcon size={14} class="check-icon" />
					{/if}
				</div>
				{#if option.progress !== undefined}
					<span class="option-progress" aria-label={t("versionDownloader.downloading")}><Loading size={14} /> {option.progress}%</span>
				{:else if option.download}
					<button type="button" class="option-download" tabindex="-1"
						aria-label={`${t("versionDownloader.downloadBtn")} ${option.label}`}
						onclick={() => { triggerEl.focus({ preventScroll: true }); option.download?.(); }}
						onkeydown={(event) => {
							if (event.key === "ArrowLeft" || event.key === "Tab") {
								triggerEl.focus({ preventScroll: true });
								if (event.key === "Tab") close();
								else event.preventDefault();
							} else if (event.key === "Escape") handleKeydown(event);
						}}><Icon name="ui:download" size={14} />{t("versionDownloader.downloadBtn")}</button>
				{/if}
				</div>
			{/each}
			</div>
{/snippet}

<style>
	.versionControls { display:flex; gap:6px; min-width:0; }
	.versionControls .select-trigger { flex:1; min-width:0; }
	.expand { display:grid; place-items:center; flex:0 0 38px; border:1px solid var(--border); background:var(--bg-input); color:var(--text-secondary); border-radius:var(--border-radius-sm); cursor:pointer; }
	.expand:hover:not(:disabled) { color:var(--accent); background:var(--surface-hover); }
	.expand:disabled { opacity:.5; cursor:default; }
	.fullVersions { display:flex; flex-direction:column; height: min(60vh, 590px); gap:6px; }
	.fullVersions .option-list { scrollbar-width:thin; padding:2px; }
	.fullVersions .option-row { background:var(--bg-card); border:1px solid var(--border); border-radius:var(--border-radius-sm); margin-bottom:6px; }
	.fullVersions .select-option { padding:12px; }
	.fullVersions .select-option-label { white-space:normal; overflow-wrap:anywhere; }

	.select-option-badge.success { color: var(--color-version-installed); }
	.option-row { display: flex; align-items: center; }
	.option-row:not(:last-child) { margin-bottom: 2px; }
	.option-row > .select-option { flex: 1; min-width: 0; }
	.option-download, .option-progress { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; margin-inline: 5px; font-size: 0.75rem; }
	.option-download { color: var(--text-primary); background: var(--surface-hover); border: 1px solid var(--border); border-radius: var(--border-radius-sm); padding: 4px 6px; cursor: pointer; }
	.selected-value {
		display: flex;
		align-items: center;
		min-width: 0;
		flex: 1;
	}
	.option-copy {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
		flex: 1;
		text-align: start;
	}
	.option-subtitle {
		font-size: var(--font-size-label);
		font-weight: normal;
		color: var(--text-secondary);
		line-height: 1.4;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.option-status {
		display: inline-flex;
		color: var(--text-muted);
		flex-shrink: 0;
	}
	.select-trigger:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.version-query {
		flex: none;
		min-width: 0;
		padding: 9px;
		border: 1px solid var(--accent);
		border-radius: 8px;
		background: var(--bg-input);
		color: var(--text-primary);
		font: inherit;
		font-size: .82rem;
		margin-bottom: 6px;
	}
	.no-match { padding: 8px; color: var(--text-secondary); font-size: .8rem; }
	.option-list { position: relative; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }
	.select-dropdown {
		display: flex;
		flex-direction: column;
		overflow: hidden;
		box-sizing: border-box;
		overscroll-behavior: contain;
		scrollbar-width: none;
	}
	.select-dropdown::-webkit-scrollbar {
		display: none;
	}
	.select-option.highlighted {
		background: var(--surface-hover);
		color: var(--text-primary);
		outline: 1px solid var(--accent);
		outline-offset: -1px;
	}
	.compact .input-label {
		font-size: var(--font-size-label);
		font-weight: var(--font-weight-bold);
		letter-spacing: 0.06em;
		color: var(--text-secondary);
		text-transform: uppercase;
		margin: 0;
	}
	.compact .select-trigger {
		min-height: var(--control-min-height, 38px);
		padding: var(--control-compact-padding, 8px 12px);
		font-size: var(--font-size-sm);
		font-weight: var(--font-weight-medium);
		border-radius: var(--border-radius);
		background: var(--bg-card-gradient), var(--surface-input);
		box-shadow: var(--shadow-sm);
	}
	.compact .select-trigger:hover:not(:disabled),
	.compact .select-trigger.open {
		border-color: var(--accent);
		background: var(--surface-hover);
	}
	.compact .select-trigger.open {
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
	}
	.select-dropdown.compact {
		padding: var(--select-menu-padding, 6px);
		border-radius: var(--border-radius);
		border-color: color-mix(in srgb, var(--accent) 25%, var(--border));
		box-shadow: var(--shadow-lg, 0 12px 32px rgba(0, 0, 0, 0.3));
	}
	.compact .select-option {
		min-height: var(--select-option-min-height, 36px);
		box-sizing: border-box;
		padding: var(--control-compact-padding, 8px 10px);
		gap: var(--space-sm);
		font-size: var(--font-size-sm);
		border: var(--border-width) solid transparent;
	}
	.compact .select-option.selected {
		background: color-mix(
			in srgb,
			var(--accent) 12%,
			var(--surface-dropdown)
		);
		border-color: color-mix(in srgb, var(--accent) 25%, transparent);
		color: var(--text-primary);
	}
	.compact .select-option-label {
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.select-spinner {
		width: 14px;
		height: 14px;
		border: 2px solid var(--border);
		border-top-color: var(--accent);
		border-radius: 50%;
		animation: select-spin 0.8s linear infinite;
		flex-shrink: 0;
	}

	@keyframes select-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.option-icon {
		font-size: 1.2em;
		line-height: 1;
		margin-right: 6px;
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
	}

	.option-img {
		width: 1.2em;
		height: 1.2em;
		display: block;
		filter: var(--icon-filter);
	}

	.selected-value .option-icon {
		margin-right: 4px;
	}

	@media (prefers-reduced-motion: reduce) {
		.select-spinner {
			animation: none;
		}
	}
</style>
