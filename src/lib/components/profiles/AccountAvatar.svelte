<script lang="ts">
	import { avatarSource } from "$lib/state/avatarCache.svelte";
	interface Props {
		avatarSvg: string;
		username: string;
	}
	let { avatarSvg, username }: Props = $props();
	const fallbackSrc = "/images/moonlight-avatar.png";
	const avatarSrc = $derived(
		avatarSvg
			? avatarSource(avatarSvg)
			: fallbackSrc,
	);
</script>

{#key avatarSrc}
	<img
		src={avatarSrc}
		alt={username}
		onerror={(event) => {
			if (event.currentTarget.getAttribute("src") !== fallbackSrc) {
				event.currentTarget.setAttribute("src", fallbackSrc);
			}
		}}
	/>
{/key}
