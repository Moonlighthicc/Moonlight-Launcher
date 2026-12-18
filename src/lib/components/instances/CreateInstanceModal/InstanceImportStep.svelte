<script lang="ts">
	import { getLoaderLogo } from "$lib/icons/logos";
	import Icon from "$lib/icons/Icon.svelte";
	import { shouldReduceAnimations } from "$lib/utils/animations";
	import {
		cancelInstanceImport,
		parseLocalModpack,
		detectInstanceZip,
		importInstanceZip,
	} from "$lib/api/cubicApi";
	import { t } from "$lib/i18n";
	import { showSuccess } from "$lib/state/state.svelte";
	import type {
		InstanceImportPlan,
		LocalModpackInfo,
	} from "$lib/types/types";
	import {
		MAX_INSTANCE_NAME_LEN,
		isValidInstanceName,
	} from "$lib/utils/instanceName";
	import { open as openDialog } from "@tauri-apps/plugin-dialog";
	import ModpackImportStep from "./ModpackImportStep.svelte";
	import { onDestroy, untrack } from "svelte";

	let {
		onImported,
		initialPath,
		loading = $bindable(false),
	}: {
		onImported?: () => void;
		loading?: boolean;
		initialPath?: string | null;
	} = $props();

	let filePath = $state<string | null>(null);
	let plan = $state<InstanceImportPlan | null>(null);
	let previewToken = $state("");
	let targetName = $state("");
	let pack = $state<LocalModpackInfo | null>(null);
	let generation = 0;
	let importing = $state(false);
	let error = $state<string | null>(null);

	async function selectFile() {
		try {
			const selected = await openDialog({
				multiple: false,
				filters: [
					{ name: "ZIP / MRPACK", extensions: ["zip", "mrpack"] },
				],
				title: t("createInstance.importInstanceSelect"),
			});
			if (selected && typeof selected === "string") {
				filePath = selected;
				await detectArchive();
			}
		} catch (e) {
			console.error("Error selecting file:", e);
		}
	}

	async function detectArchive() {
		if (!filePath) return;
		const path = filePath;
		const current = ++generation;
		pack = null;
		if (previewToken) {
			void cancelInstanceImport(previewToken);
		}
		loading = true;
		error = null;
		plan = null;
		previewToken = "";
		targetName = "";
		try {
			const isMrpack = path.toLowerCase().endsWith(".mrpack");
			const info = await parseLocalModpack(path, !isMrpack);
			if (generation !== current) return;
			if (info || isMrpack) {
				pack = info;
				if (!info) error = t("modpack.readError");
				return;
			}
			const detected = await detectInstanceZip(path);
			if (generation !== current) {
				if (detected) void cancelInstanceImport(detected.preview_token);
				return;
			}
			if (detected) {
				plan = detected;
				previewToken = detected.preview_token;
				targetName = detected.sanitized_name;
			} else {
				error = t("createInstance.importInstanceDetectErr");
			}
		} catch (e) {
			console.error("Error detecting instance archive:", e);
			error = t("createInstance.importInstanceDetectErr");
		} finally {
			if (generation === current) loading = false;
		}
	}

	async function handleImport() {
		if (
			!filePath ||
			!plan ||
			!previewToken ||
			!isValidInstanceName(targetName)
		)
			return;
		loading = true;
		importing = true;
		error = null;
		try {
			const result = await importInstanceZip(
				previewToken,
				targetName.trim(),
			);
			if (result) {
				showSuccess(
					t("createInstance.importInstanceSuccessTitle"),
					t("createInstance.importInstanceSuccessMessage"),
				);
				reset();
				onImported?.();
			} else {
				error = t("createInstance.importInstanceError");
			}
		} catch (e) {
			console.error("Error importing instance archive:", e);
			error = t("createInstance.importInstanceError");
		} finally {
			loading = false;
			importing = false;
		}
	}

	function reset() {
		if (previewToken) {
			void cancelInstanceImport(previewToken);
		}
		filePath = null;
		plan = null;
		previewToken = "";
		targetName = "";
		error = null;
		loading = false;
		importing = false;
	}

	onDestroy(() => {
		generation++;
		if (previewToken) {
			void cancelInstanceImport(previewToken);
		}
	});

	$effect(() => {
		const path = initialPath;
		if (path)
			untrack(() => {
				filePath = path;
				void detectArchive();
			});
	});
</script>

{#if pack && filePath}
	<ModpackImportStep
		packInfo={pack}
		packPath={filePath?.split(/[\\/]/).pop()}
		bind:loading
		{onImported}
		onChangeFile={selectFile}
	/>
{:else}
	<div class="instance-import" class:motion={!shouldReduceAnimations()}>
		{#if error}
			<div class="step-error">{error}</div>
		{/if}

		{#if !plan}
			<div class="import-empty" aria-busy={loading}>
				<div class="source-icon"><Icon name="instance:folder" size={28} /></div>
				<strong>{t("createInstance.importModpackBtn")}</strong>
				<p>{t("createInstance.importInstanceHint")}</p>
				<button
					type="button"
					class="btn-primary"
					onclick={selectFile}
					disabled={loading}
				>
					{#if loading}
						<span class="spinner" aria-hidden="true"></span>
					{:else}
						<Icon name="instance:folder" size={17} />
					{/if}
					{loading
						? t("createInstance.importInstanceAnalyzing")
						: t("createInstance.importInstanceSelect")}
				</button>
			</div>
			<div class="format-list">
				{#each [{name: "Modrinth", ext: ".mrpack"}, {name: "CurseForge", ext: ".zip"}, {name: t("createInstance.importInstanceTab"), ext: ".zip"}] as source (source.name)}
					<button type="button" class="format-option" onclick={selectFile} disabled={loading}>
						<Icon name="instance:puzzle" size={20} />
						<span><strong>{source.name}</strong><small>{source.ext}</small></span>
						<Icon name="ui:chevron-right" size={14} />
					</button>
				{/each}
			</div>
		{:else}
			<div class="import-preview">
				<div class="preview-header">
					<span class="file-name" title={filePath ?? ""}>
						{filePath?.split(/[\\/]/).pop()}
					</span>
					<button
						type="button"
						class="btn-secondary"
						onclick={selectFile}
						disabled={importing}
					>
						{t("createInstance.importInstanceChangeFile")}
					</button>
				</div>

				<div class="identity-preview">
					<img src={getLoaderLogo(plan.loader ?? "vanilla")} alt="" />
					<div><strong>{plan.original_name}</strong>
					<div class="format-badge">
					{t("createInstance.importInstanceDetected", {
						format: plan.format_name,
					})}
				</div>

				</div></div>
				{#if plan.pack_version || plan.author || plan.summary}
					<div class="pack-details">
						{#if plan.pack_version}<strong>{t("mrpackExport.version")} · {plan.pack_version}</strong>{/if}
						{#if plan.author}<span>{t("mrpackExport.author")} · {plan.author}</span>{/if}
						{#if plan.summary}<p>{plan.summary}</p>{/if}
					</div>
				{/if}

				<div class="input-group">
					<label class="input-label" for="import-instance-name">
						{t("createInstance.nameLabel")}
					</label>
					<input
						id="import-instance-name"
						type="text"
						class="text-input"
						class:error={!isValidInstanceName(targetName)}
						maxlength={MAX_INSTANCE_NAME_LEN}
						bind:value={targetName}
						disabled={importing}
					/>
				</div>

				<div class="info-grid">
					<div class="info-row">
						<span class="info-label">
							{t("createInstance.mcVersionLabel")}
						</span>
						<span class="info-value">
							{plan.minecraft_version ?? "—"}
						</span>
					</div>
					<div class="info-row">
						<span class="info-label">
							{t("createInstance.versionLabel")}
						</span>
						<span class="info-value">
							{plan.loader ?? "Vanilla"}
							{plan.loader_version
								? ` ${plan.loader_version}`
								: ""}
						</span>
					</div>
				</div>

				{#if plan.warnings.length > 0}
					<div class="warnings">
						{#each plan.warnings as warning (warning)}
							<div class="warning-item">{warning}</div>
						{/each}
					</div>
				{/if}
			</div>

			<div class="footer-actions">
				<button
					type="button"
					class="btn-secondary"
					onclick={reset}
					disabled={importing}
				>
					{t("createInstance.cancel")}
				</button>
				<button
					type="button"
					class="btn-primary"
					onclick={handleImport}
					disabled={importing || !isValidInstanceName(targetName)}
				>
					{importing
						? t("createInstance.importInstanceImporting")
						: t("createInstance.importInstanceImportBtn")}
				</button>
			</div>
		{/if}
	</div>
{/if}

<style>
	.instance-import {
		display: flex;
		flex-direction: column;
		gap: 16px;
		min-width: 0;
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

	.import-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 10px;
		padding: 24px 16px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--bg-card);
		flex: 1;
		color: var(--text-secondary);
		font-size: 0.85rem;
		text-align: center;
	}

	.import-empty strong {
		color: var(--text-primary);
		font-size: 1.1rem;
	}

	.import-empty p {
		margin: 0;
		max-width: 42ch;
		line-height: 1.5;
		text-wrap: balance;
	}

	.import-empty .btn-primary {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 6px;
		padding: 10px 20px;
		border-radius: 10px;
	}

	.spinner {
		width: 15px;
		height: 15px;
		border: 2px solid currentColor;
		border-right-color: transparent;
		border-radius: 50%;
	}

	@media (prefers-reduced-motion: no-preference) {
		.motion .import-empty,
		.motion .import-preview {
			animation: reveal 240ms ease-out;
		}

		.motion .spinner {
			animation: spin 800ms linear infinite;
		}

	}

	@keyframes reveal {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}

	@keyframes spin {
		to { transform: rotate(360deg); }
	}

	.pack-details {
		display: grid;
		gap: 6px;
		padding: 14px;
		background: var(--bg-card);
		border-radius: 10px;
		overflow-wrap: anywhere;
		white-space: pre-line;
	}

	.import-preview {
		display: flex;
		flex-direction: column;
		gap: 14px;
		flex: 1;
	}

	.preview-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 10px 12px;
		background: rgba(var(--accent-rgb, 255, 255, 255), 0.02);
		border: 1px solid var(--border);
		border-radius: 8px;
	}

	.file-name {
		font-size: 0.8rem;
		color: var(--text-primary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		min-width: 0;
	}

	.format-badge {
		font-size: 0.75rem;
		font-weight: 600;
		padding: 6px 12px;
		border-radius: 8px;
		background: rgba(var(--accent-rgb), 0.08);
		color: var(--text-secondary);
		align-self: flex-start;
	}

	.input-group {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.input-label {
		font-size: 0.7rem;
		font-weight: 600;
		color: var(--text-secondary);
		text-transform: uppercase;
		letter-spacing: 0.5px;
	}

	.text-input {
		width: 100%;
		padding: 8px 12px;
		min-height: 36px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg-input);
		color: var(--text-primary);
		font-size: 0.85rem;
		font-family: inherit;
		outline: none;
		box-sizing: border-box;
	}

	.text-input:focus {
		border-color: var(--accent);
	}

	.text-input.error {
		border-color: var(--color-error);
		box-shadow: 0 0 0 1px var(--color-error);
	}

	.info-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
		gap: 10px;
		padding: 10px 12px;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: 8px;
	}

	.info-row {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.info-label {
		font-size: 0.65rem;
		font-weight: 600;
		color: var(--text-secondary);
		text-transform: uppercase;
		letter-spacing: 0.5px;
	}

	.info-value {
		font-size: 0.85rem;
		color: var(--text-primary);
	}

	.warnings {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.warning-item {
		font-size: 0.75rem;
		color: var(--color-warning);
		background: rgba(var(--color-warning-rgb), 0.1);
		border: 1px solid rgba(var(--color-warning-rgb), 0.2);
		border-radius: 8px;
		padding: 8px 12px;
	}

	.footer-actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 10px;
	}

	.btn-primary,
	.btn-secondary {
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
	}

	.btn-primary {
		background: var(--accent);
		color: var(--accent-text);
		border: 1px solid var(--accent);
	}

	.btn-primary:hover:not(:disabled) {
		filter: brightness(1.1);
	}

	.btn-secondary {
		background: transparent;
		color: var(--text-secondary);
		border: 1px solid var(--border);
	}

	.btn-secondary:hover:not(:disabled) {
		color: var(--text-primary);
		border-color: var(--text-secondary);
	}

	button:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.source-icon { display: grid; place-items: center; width: 52px; height: 52px; border: 1px solid var(--border); border-radius: 10px; color: var(--accent); background: var(--bg-input); }
	.format-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 8px; }
	.format-option { display: flex; align-items: center; gap: 10px; text-align: left; min-width: 0; padding: 12px; font: inherit; color: var(--text-secondary); background: var(--bg-card); border: 1px solid var(--border); border-radius: 12px; cursor: pointer; }
	.format-option:hover:not(:disabled), .format-option:focus-visible { border-color: var(--accent); background: var(--surface-hover); }
	.format-option span { flex: 1; min-width: 0; display: grid; gap: 4px; overflow-wrap: anywhere; }
	.format-option strong { color: var(--text-primary); font-size: .8rem; }
	.format-option small { font-size: .72rem; }
	.identity-preview { display: flex; align-items: center; gap: 16px; min-width: 0; }
	.identity-preview img { width: 56px; height: 56px; object-fit: contain; flex-shrink: 0; border-radius: 10px; }
	.identity-preview > div { min-width: 0; overflow-wrap: anywhere; }
	.format-badge { padding: 4px 0; background: transparent; }
	.preview-header .btn-secondary { flex-shrink: 0; }
	.pack-details p { margin: 0; color: var(--text-secondary); }
	.footer-actions { border-top: 1px solid var(--border); padding-top: 12px; flex-wrap: wrap; }
</style>
