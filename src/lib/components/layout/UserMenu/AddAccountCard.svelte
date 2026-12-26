<script lang="ts">
	import { t } from "$lib/i18n";
	import Icon from "$lib/icons/Icon.svelte";
	import {
		ACCOUNT_PROVIDERS,
		type AccountProvider,
	} from "$lib/utils/accountProviders";

	let {
		onselect,
	}: {
		onselect: (provider: AccountProvider) => void;
	} = $props();
</script>

<section class="add-card" aria-labelledby="add-account-title">
	<p id="add-account-title">{t("userMenu.accountSetup.subtitle")}</p>
	<div class="provider-grid">
		{#each ACCOUNT_PROVIDERS as provider (provider)}
			<button
				type="button"
				class="provider-option"
				data-provider={provider}
				onclick={() => onselect(provider)}
			>
				<span class="provider-icon" aria-hidden="true">
					{#if provider === "premium"}
						<img
							src="/images/icons/brand/microsoft.svg"
							alt=""
							width="22"
							height="22"
						/>
					{:else if provider === "ely"}
						<span class="ely-mark">E</span>
					{:else if provider === "offline"}
						<svg
							width="22"
							height="22"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.6"
							stroke-linecap="round"
						>
							<circle cx="12" cy="8" r="4" />
							<path d="M4 21v-2a8 8 0 0 1 16 0v2" />
						</svg>
					{:else}
						<Icon name="instance:servers" size={22} />
					{/if}
				</span>
				<span class="provider-name"
					>{provider === "premium"
						? "Microsoft"
						: t(`userMenu.accountSetup.${provider}`)}</span
				>
				<span class="provider-description"
					>{t(`userMenu.accountSetup.descriptions.${provider}`)}</span
				>
			</button>
		{/each}
	</div>
</section>

<style>
	.add-card {
		container: account-picker / inline-size;
		min-width: 0;
	}
	.add-card p {
		margin: 0 0 14px;
		font-size: 0.88rem;
		line-height: 1.5;
		color: var(--text-secondary);
	}

	.provider-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-auto-rows: 1fr;
		gap: 12px;
	}

	.provider-option {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		min-width: 0;
		padding: 16px;
		border: 1px solid var(--border);
		border-radius: var(--border-radius-sm);
		background: var(--bg-input);
		color: var(--text-primary);
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition:
			background-color 0.15s,
			border-color 0.15s;
	}

	.provider-option:hover {
		background: var(--surface-hover);
		border-color: var(--accent);
	}

	.provider-option:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.provider-icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: var(--border-radius-sm);
		background: var(--surface-selected);
		color: var(--accent);
		flex-shrink: 0;
	}

	.ely-mark {
		font-size: 1.25rem;
		font-weight: 800;
	}

	.provider-name {
		font-size: 0.8rem;
		font-weight: 650;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}

	.provider-description {
		font-size: 0.7rem;
		line-height: 1.5;
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	@container account-picker (max-width: 410px) {
		.provider-grid {
			grid-template-columns: minmax(0, 1fr);
		}

		.provider-option {
			display: grid;
			grid-template-columns: 32px minmax(0, 1fr);
			column-gap: 10px;
			row-gap: 2px;
		}

		.provider-icon {
			grid-row: span 2;
			align-self: center;
		}
	}
</style>
