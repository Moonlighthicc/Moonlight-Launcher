<script lang="ts">
	import Icon from "$lib/icons/Icon.svelte";
	import { t } from "$lib/i18n";
	import { fade } from "svelte/transition";
	let { descriptionId, label = false }: { descriptionId: string; label?: boolean } = $props();
	function duration(ms: number) {
		return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;
	}
</script>

<span class="launch-hint" class:label in:fade|global={{ duration: duration(110) }}
	out:fade|global={{ duration: duration(190) }}>
	<span class="hint-icon" aria-hidden="true"><Icon name="ui:play" size={11} /></span>
	<span id={descriptionId} class:hidden-label={!label}>{t("library.clickAgainToPlay")}</span>
</span>

<style>
	.launch-hint {
		position: absolute;
		z-index: 2;
		inset: 0 0 auto auto;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		min-width: 17px;
		min-height: 17px;
		padding-inline: 2px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--bg-card);
		color: var(--text-primary);
		pointer-events: none;
	}
	.label { inset: 5px 5px auto auto; padding: 3px 6px; font-size: .68rem; font-weight: 650; }
	.hint-icon { display: flex; }
	.hidden-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
