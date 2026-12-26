<script lang="ts">
	import { t } from "$lib/i18n";
	import type { ReleaseChannel } from "$lib/utils/modpackVersions";
	import type { PackLoader } from "$lib/utils/modpackLoaders";
	import PackLoaderBadge from "./PackLoaderBadge.svelte";

	let { channel, loaders = [] }: { channel?: ReleaseChannel; loaders?: PackLoader[] } = $props();
</script>

{#if channel || loaders.length}
	<span class="badges">
		{#if channel}
			<span data-channel={channel}>{t(`createInstance.pack.${channel}`)}</span>
		{/if}
		{#each loaders as loader (loader)}
			<PackLoaderBadge {loader} />
		{/each}
	</span>
{/if}

<style>
	.badges { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 5px; min-width: 0; }
	[data-channel] { padding: 2px 6px; border-radius: var(--border-radius-sm); font-size: .7rem; font-weight: 600; white-space: nowrap; }
	[data-channel="release"] { background: #8bd9a0; color: #163821; }
	[data-channel="beta"] { background: #efbf70; color: #422900; }
	[data-channel="alpha"] { background: #ed8e91; color: #481719; }
</style>
