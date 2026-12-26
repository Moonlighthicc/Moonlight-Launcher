<script lang="ts">
	import ModalBase from "./ModalBase.svelte";
	import ToggleSwitch from "../ui/ToggleSwitch.svelte";
	import { t } from "$lib/i18n";
	import { warning, hideWarning, retryConnection, finishWarning } from "$lib/state/offlineWarning.svelte";
</script>

<ModalBase bind:open={warning.open} title={t("offlineLaunch.title")} width="480px"
	focusOnOpen onclose={() => finishWarning(false)}>
	<p>{t("offlineLaunch.body")}</p>
	<div class="option">
		<ToggleSwitch id="skip-offline" checked={warning.hidden}
			onchange={(event) => hideWarning(event.currentTarget.checked)} />
		<label for="skip-offline">{t("offlineLaunch.hide")}</label>
	</div>
	{#snippet footer()}
		<button class="btn-primary" onclick={() => finishWarning(true)}>{t("offlineLaunch.launch")}</button>
		<button class="btn-secondary" disabled={warning.checking} onclick={retryConnection}>
			{t(warning.checking ? "offlineLaunch.checking" : "offlineLaunch.retry")}
		</button>
		<button class="btn-secondary" onclick={() => finishWarning(false)}>{t("offlineLaunch.close")}</button>
	{/snippet}
</ModalBase>

<style>
	p { margin: 0 0 20px; line-height: 1.55; }
	.option { display: flex; align-items: center; gap: 12px; }
	label { cursor: pointer; }
</style>
