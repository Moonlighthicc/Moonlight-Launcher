<script lang="ts">
	import Icon from "$lib/icons/Icon.svelte";
	import { t } from "$lib/i18n";

	let narrow = $state(false);
	let {
		loaderTab,
		LOADERS,
		onswitch,
		idPrefix,
		panelId,
	}: {
		loaderTab: string;
		LOADERS: Array<{ value: string; label: string; iconName: string }>;
		onswitch: (tab: string) => void;
		idPrefix: string;
		panelId: string;
	} = $props();

	function handleKeydown(event: KeyboardEvent, index: number) {
		let next: number;
		switch (event.key) {
			case "ArrowDown":
			case "ArrowRight":
				next = (index + 1) % LOADERS.length;
				break;
			case "ArrowUp":
			case "ArrowLeft":
				next = (index - 1 + LOADERS.length) % LOADERS.length;
				break;
			case "Home":
				next = 0;
				break;
			case "End":
				next = LOADERS.length - 1;
				break;
			default:
				return;
		}
		event.preventDefault();
		const target = event.currentTarget as HTMLButtonElement;
		const button =
			target.parentElement?.querySelectorAll<HTMLButtonElement>(
				"[role=tab]",
			)[next];
		button?.focus();
		button?.scrollIntoView({ block: "nearest", inline: "nearest" });
		onswitch(LOADERS[next].value);
	}
</script>

<svelte:window bind:innerWidth={null, width => narrow = width <= 760} />

<div
	class="catalog-tabs"
	role="tablist"
	aria-orientation={narrow ? "horizontal" : "vertical"}
	aria-label={t("versionDownloader.title")}
>
	{#each LOADERS as loader, index (loader.value)}
		<button
			type="button"
			role="tab"
			id={`${idPrefix}-${loader.value}`}
			class="catalog-tab"
			class:active={loaderTab === loader.value}
			aria-selected={loaderTab === loader.value}
			aria-controls={panelId}
			tabindex={loaderTab === loader.value ? 0 : -1}
			onclick={() => onswitch(loader.value)}
			onkeydown={(e) => handleKeydown(e, index)}
		>
			<Icon name={loader.iconName} size={18} />
			<span>{loader.label}</span>
		</button>
	{/each}
</div>

<style>
	.catalog-tabs {
		display: flex;
		flex-shrink: 0;
		flex-direction: column;
		padding-bottom: 10px;
		gap: 4px;
		overflow-x: auto;
		border-bottom: 1px solid var(--border);
		scrollbar-width: thin;
	}
	.catalog-tab {
		position: relative;
		display: flex;
		flex: 1 0 auto;
		align-items: center;
		justify-content: flex-start;
		gap: 8px;
		padding: 8px 10px;
		border: 0;
		border-radius: var(--launcher-control-radius);
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-size: 0.8rem;
		font-weight: 600;
		white-space: nowrap;
		cursor: pointer;
		transition:
			color 0.15s,
			background-color 0.15s;
	}

	.catalog-tab:hover {
		color: var(--text-primary);
		background: var(--surface-hover);
	}
	.catalog-tab.active {
		color: var(--text-primary);
		background: var(--launcher-selected);
		box-shadow: inset 3px 0 var(--accent);
	}
	.catalog-tab:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -3px;
	}
	@media (max-width: 760px) {
        .catalog-tabs { flex: 0 0 100%; flex-direction: row; min-width: 0; padding-bottom: 4px; }
        .catalog-tab { justify-content: center; }
        .catalog-tab.active { box-shadow: inset 0 -3px var(--accent); }
    }
</style>
