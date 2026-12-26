<script lang="ts">
	import { t } from "$lib/i18n";

	let { query = $bindable() }: { query: string } = $props();
</script>

<label>
	<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
		<circle cx="10" cy="10" r="7" />
		<path d="m15 15 6 6" />
	</svg>
	<input type="search" bind:value={query} placeholder={t("userMenu.searchAccounts")} aria-label={t("userMenu.searchAccounts")} />
</label>

<style>
	label {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 10px;
		min-height: 36px;
		border: 1px solid var(--border);
		border-radius: var(--border-radius-sm);
		background: var(--bg-input);
		color: var(--text-muted);
	}
	label:focus-within { border-color: var(--accent); color: var(--accent); }
	input {
		flex: 1;
		min-width: 0;
		background: transparent;
		color: var(--text-primary);
		border: none;
		outline: none;
		font: inherit;
		font-size: 0.85rem;
	}
</style>
