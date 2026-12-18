<script lang="ts">
	import { onDestroy } from "svelte";
	import {
		installMrpack,
		installCurseForgeModpack,
		searchModrinth,
	} from "$lib/api/cubicApi";
	import { t } from "$lib/i18n";
	import PackInfo from "./PackInfo.svelte";
	import type { LocalModpackInfo } from "$lib/types/types";
	import {
		MAX_INSTANCE_NAME_LEN,
		isValidInstanceName,
		sanitizeInstanceName,
	} from "$lib/utils/instanceName";

	let {
		packInfo,
		packPath,
		onChangeFile,
		onImported,
		loading = $bindable(false),
	}: {
		packInfo: LocalModpackInfo;
		packPath: string;
		onChangeFile: () => void;
		onImported?: () => void;
		loading?: boolean;
	} = $props();

	let name = $state("");
	let error = $state<string | null>(null);
	let disposed = false;
	onDestroy(() => {
		disposed = true;
	});
	$effect(() => {
		const value = packInfo.info.name;
		name = isValidInstanceName(value) ? value : sanitizeInstanceName(value);
	});

	async function handleImport() {
		if (disposed || loading || !isValidInstanceName(name)) return;
		const importPath = packPath;
		const importName = name.trim();
		const format = packInfo.format;
		loading = true;
		error = null;
		try {
			let iconUrl: string | undefined;
			try {
				const searchResult = await searchModrinth(
					importName,
					"",
					undefined,
					null,
					"downloads",
					1,
					0,
					"modpack",
				);
				if (searchResult && searchResult.hits.length > 0) {
					iconUrl = searchResult.hits[0].icon_url ?? undefined;
				}
			} catch {
				/* ignore search errors */
			}

			if (disposed) return;
			const onDone = () => {
				if (disposed) return;
				loading = false;
				onImported?.();
			};
			const onError = (err: unknown) => {
				if (!disposed) error = String(err);
			};
			const result =
				format === "modrinth"
					? await installMrpack(
							importPath,
							importName,
							iconUrl,
							onDone,
							onError,
						)
					: await installCurseForgeModpack(
							importPath,
							importName,
							undefined,
							undefined,
							iconUrl,
							onDone,
							onError,
						);
			if (!disposed && !result && !error)
				error = t("createInstance.createErr");
		} catch (e) {
			if (!disposed) error = String(e);
		} finally {
			if (!disposed) loading = false;
		}
	}
</script>

<div class="modpack-import-step">
	{#if error}
		<div class="step-error">{error}</div>
	{/if}

	<div class="modpack-summary">
		<div class="import-name-section">
			<div class="input-group">
				<label class="input-label" for="modpack-import-name">
					{t("createInstance.nameLabel")}
				</label>
				<input
					id="modpack-import-name"
					type="text"
					class="text-input"
					maxlength={MAX_INSTANCE_NAME_LEN}
					bind:value={name}
					disabled={loading}
					onkeydown={(e) => e.key === "Enter" && handleImport()}
				/>
			</div>
		</div>
		<PackInfo
			packInfo={packInfo.info}
			format={packInfo.format}
			disabled={loading}
			onChangeFile={() => {
				if (!loading) onChangeFile();
			}}
		/>
	</div>

	<div class="import-actions">
		<button
			type="button"
			class="btn-primary"
			onclick={handleImport}
			disabled={loading || !isValidInstanceName(name)}
		>
			{loading
				? t("createInstance.importingBtn")
				: t("createInstance.importBtn")}
		</button>
	</div>
</div>

<style>
	.modpack-import-step {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.step-error {
		color: var(--color-error);
		font-size: 0.8rem;
		background: rgba(var(--color-error-rgb), 0.1);
		border: 1px solid rgba(var(--color-error-rgb), 0.2);
		border-radius: 8px;
		padding: 10px;
		text-align: center;
		font-weight: 500;
	}

	.modpack-summary {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.import-name-section :global(.text-input) {
		width: 100%;
		min-height: 36px;
		padding: 8px 12px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg-input);
		color: var(--text-primary);
		font-size: 0.82rem;
		font-family: inherit;
		outline: none;
		box-sizing: border-box;
	}

	.import-name-section :global(.text-input:focus) {
		border-color: var(--accent);
	}

	.import-actions {
		display: flex;
		justify-content: flex-end;
		border-top: 1px solid var(--border);
		padding-top: 12px;
	}

	.btn-primary {
		padding: 8px 16px;
		border-radius: 8px;
		font-size: 0.8rem;
		font-weight: 600;
		font-family: inherit;
		cursor: pointer;
		transition:
			background 0.15s,
			opacity 0.15s,
			border-color 0.15s;
		background: var(--accent);
		color: var(--accent-text);
		border: 1px solid var(--accent);
	}

	.btn-primary:hover:not(:disabled) {
		filter: brightness(1.1);
	}

	button:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.input-group {
		margin-top: 4px;
	}

	.input-label {
		font-size: 0.7rem;
		font-weight: 600;
		color: var(--text-secondary);
		text-transform: uppercase;
		letter-spacing: 0.5px;
		margin-bottom: 5px;
		display: block;
	}
</style>
