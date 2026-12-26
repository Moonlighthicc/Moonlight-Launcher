<script lang="ts">
	import { t } from "$lib/i18n";
	import Select from "$lib/components/layout/Select.svelte";
	let { value, options, onchange, disabled = false }: {
		value: string;
		options: { value: string; label: string }[];
		onchange: (value: string) => void;
		disabled?: boolean;
	} = $props();
</script>

<div class="sort-menu" title={t("market.filter.sortBy")}>
	<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
		<path d="M2 4h12M2 8h8M2 12h4"/>
	</svg>
	<Select compact {value} {options} {onchange} {disabled} placeholder={t("market.filter.sortBy")} />
</div>

<style>
	.sort-menu { position: relative; width: min(204px, 100%); flex-shrink: 0; }
	.sort-menu > svg { position: absolute; z-index: 1; left: 10px; top: 50%; transform: translateY(-50%); pointer-events: none; color: var(--text-secondary); }
	.sort-menu :global(.custom-select-container.compact .select-trigger) {
		padding: 7px 10px 7px 34px;
		background: var(--glass-tile);
		border: 1px solid var(--glass-line);
		border-radius: 10px;
		font-size: .78rem;
	}
	.sort-menu :global(.custom-select-container.compact .select-trigger:is(:hover, :focus-visible, .open)) { border-color: var(--accent); }
</style>
