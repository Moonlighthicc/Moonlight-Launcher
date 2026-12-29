<script lang="ts">
	import "./market-detail.css";
	import { isPackProtected } from "$lib/utils/modpackMods";
	import { marketIconSrc } from "$lib/utils/marketIcons";
	import { onDestroy, tick } from "svelte";
	import { t } from "$lib/i18n";
	import {
		openUrl,
		getCurseForgeFileDownloadUrl,
		type ModDownloadInfo,
	} from "$lib/api/cubicApi";
	import Icon from "$lib/icons/Icon.svelte";
	import Loading from "$lib/icons/Loading.svelte";
	import MoonlightLogo from "./MoonlightLogo.svelte";
	import { packLoaders } from "$lib/utils/modpackLoaders";
	import Select from "$lib/components/layout/Select.svelte";
	import MarkdownRenderer from "$lib/components/ui/MarkdownRenderer.svelte";
	import HtmlRenderer from "$lib/components/ui/HtmlRenderer.svelte";
	import MarketDependenciesModal from "./MarketDependenciesModal.svelte";
	import MarketProjectInfo from "./MarketProjectInfo.svelte";
	import type { MarketDetailState } from "$lib/state/marketState.svelte";
	import type {
		MarketProject,
		MarketVersion,
		ContentType,
		MarketSource,
	} from "$lib/types/market";
	import type {
		CurseForgeProject,
		ModrinthProjectFull,
	} from "$lib/types/types";
	import type {
		DependencyConflict,
		ResolvedDependency,
	} from "$lib/types/dependency";

	interface Props {
		project: MarketProject;
		icon?: string | null;
		source: MarketSource;
		contentType: ContentType;
		detail: MarketDetailState;
		selectedVersion: MarketVersion | null;
		isVersionCompatible: (version: MarketVersion) => boolean;
		onVersionSelect: (version: MarketVersion) => void;
		onRefreshVersions?: () => void;
		onPrepareInstall: () => Promise<{
			tree: ResolvedDependency[];
			conflicts: DependencyConflict[];
			installedProjectIds: Set<string>;
		}>;
		onInstallQueue: (queue: ModDownloadInfo[]) => Promise<void>;
		onUninstall: () => void;
		onToggleEnabled: () => void;
		onClose: () => void;
		localActionsDisabled?: boolean;
		localActionError?: string;
	}

	let {
		project,
		icon = project.icon,
		source = "modrinth",
		contentType = "mods",
		detail,
		selectedVersion,
		isVersionCompatible,
		onVersionSelect,
		onRefreshVersions,
		onPrepareInstall,
		onInstallQueue,
		onUninstall,
		onToggleEnabled,
		onClose,
		localActionsDisabled = false,
		localActionError,
	}: Props = $props();

	let installing = $state(false);
	let actionError = $state<string | null>(null);
	let failedPrimary = $state<string | null>(null);
	let failedRemote = $state<string | null>(null);
	const curseforgeProject = $derived(
		project.source === "curseforge"
			? (detail.fullProject as CurseForgeProject | undefined)
			: undefined,
	);
	const remoteIcon = $derived(
		project.source === "curseforge"
			? curseforgeProject?.logo?.url
			: project.source === "modrinth"
				? (detail.fullProject as ModrinthProjectFull | undefined)
						?.icon_url
				: undefined,
	);
	const primarySrc = $derived(marketIconSrc(icon));
	const remoteSrc = $derived(marketIconSrc(remoteIcon));
	const showPrimary = $derived(!!primarySrc && primarySrc !== failedPrimary);
	const iconSrc = $derived(
		showPrimary
			? primarySrc
			: remoteSrc !== failedRemote && remoteSrc !== failedPrimary
				? remoteSrc
				: null,
	);
	const author = $derived(
		project.author.trim() ||
			curseforgeProject?.authors
				?.map(({ name }) => name)
				.filter(Boolean)
				.join(", "),
	);

	let modalOpen = $state(false);
	let resolvingDeps = $state(false);
	let depTree = $state<ResolvedDependency[]>([]);
	let depConflicts = $state<DependencyConflict[]>([]);
	let installedProjectIds = $state<Set<string>>(new Set());
	let modalError = $state<string | null>(null);
	let disposed = false;
	let downloading = $state(false);
	let installGeneration = 0;
	const ownInstalledMod = $derived(
		contentType === "mods" &&
			!!project.installed &&
			project.installed.pack_name == null &&
			!isPackProtected(project.installed),
	);
	const canManageVersions = $derived(
		ownInstalledMod &&
			!!project.installed?.project_id &&
			(project.source === "modrinth" || project.source === "curseforge"),
	);
	const currentVersion = $derived(
		detail.versions.find((version) => version.isInstalled),
	);
	const latestVersion = $derived.by(() => {
		const candidates = detail.versions.filter(
			(version) =>
				isVersionCompatible(version) &&
				(!version.versionType ||
					version.versionType === "release" ||
					version.versionType === currentVersion?.versionType),
		);
		return (
			candidates.sort(
				(a, b) =>
					Date.parse(b.datePublished) - Date.parse(a.datePublished),
			)[0] ?? null
		);
	});
	const hasUpdate = $derived(
		!!latestVersion &&
			!latestVersion.isInstalled &&
			(!currentVersion ||
				Date.parse(latestVersion.datePublished) >
					Date.parse(currentVersion.datePublished)),
	);
	const versionActionsDisabled = $derived(
		localActionsDisabled ||
			installing ||
			resolvingDeps ||
			detail.loading ||
			!project.installed?.sha1,
	);

	async function updateLatest() {
		if (!latestVersion || !hasUpdate || versionActionsDisabled) return;
		onVersionSelect(latestVersion);
		await tick();
		await handleInstall();
	}

	function releaseDependencies() {
		depTree = [];
		depConflicts = [];
		installedProjectIds = new Set();
	}
	onDestroy(() => {
		disposed = true;
		installGeneration++;
		releaseDependencies();
	});

	const bodySource = $derived(
		project.source !== "curseforge"
			? ((detail.fullProject as ModrinthProjectFull | undefined)?.body ??
					"")
			: "",
	);

	const curseforgeBodySource = $derived(
		project.source === "curseforge"
			? (detail.curseforgeDescription ?? "")
			: "",
	);

	const readmeBaseUrl = $derived.by(() => {
		if (project.source === "curseforge") return undefined;
		const slug =
			(detail.fullProject as ModrinthProjectFull | undefined)?.slug ??
			project.slug;
		if (!slug) return undefined;
		return `https://modrinth.com/${modrinthTypePath}/${slug}`;
	});

	const versionOptions = $derived.by(() => {
		const compatible = detail.versions.filter((v) =>
			isVersionCompatible(v),
		);
		const versionsToShow =
			canManageVersions || compatible.length > 0
				? compatible
				: detail.versions;
		return versionsToShow.map((v) => ({
			value: v.id,
			channel: v.versionType,
			loaders: packLoaders(v.loaders),
			label: `${v.versionNumber}${v.isInstalled ? ` · ${t("market.modVersions.current")}` : ""} — ${v.name}`,
			subtitle:
				compatible.length > 0
					? t("market.modVersions.compatible")
					: v.gameVersions.slice(0, 2).join(", "),
		}));
	});

	function formatNumber(num: number | undefined | null): string {
		if (num == null) return "—";
		if (num >= 1_000_000) return (num / 1_000_000).toFixed(1) + "M";
		if (num >= 1_000) return (num / 1_000).toFixed(1) + "K";
		return num.toString();
	}

	async function buildSingleDownload(
		project: MarketProject,
		version: MarketVersion,
	): Promise<ModDownloadInfo | null> {
		let url = version.primaryFileUrl;
		const projectId =
			project.source === "curseforge"
				? (project.curseforgeProjectId ?? project.id)
				: (project.modrinthProjectId ?? project.id);

		if (project.source === "curseforge" && !url) {
			url =
				(await getCurseForgeFileDownloadUrl(
					Number(projectId),
					Number(version.id),
					version.primaryFileName,
				)) ?? "";
		}

		if (!url) return null;

		return {
			source: project.source === "curseforge" ? "curseforge" : "modrinth",
			url,
			filename: version.primaryFileName,
			project_id: projectId,
			version_id: version.id,
		};
	}

	async function handleInstall() {
		if (disposed || !selectedVersion || isPackProtected(project.installed))
			return;
		if (
			project.installed &&
			(!canManageVersions ||
				versionActionsDisabled ||
				selectedVersion.isInstalled ||
				!isVersionCompatible(selectedVersion))
		)
			return;
		const generation = ++installGeneration;

		installing = true;
		actionError = null;

		try {
			if (contentType !== "mods") {
				const single = await buildSingleDownload(
					project,
					selectedVersion,
				);
				if (disposed || generation !== installGeneration) return;
				if (!single) {
					throw new Error("No download URL available");
				}
				await onInstallQueue([single]);
				return;
			}

			modalOpen = true;
			resolvingDeps = true;
			modalError = null;
			depTree = [];
			depConflicts = [];
			installedProjectIds = new Set();

			const result = await onPrepareInstall();
			if (disposed || generation !== installGeneration) return;
			depTree = result.tree;
			depConflicts = result.conflicts;
			installedProjectIds = result.installedProjectIds;
		} catch (e) {
			if (disposed || generation !== installGeneration) return;
			modalError = String(e ?? "Install failed");
			actionError = String(e ?? "Install failed");
		} finally {
			if (!disposed && generation === installGeneration) {
				resolvingDeps = false;
				installing = false;
			}
		}
	}

	async function handleConfirmInstall(queue: ModDownloadInfo[]) {
		if (disposed || downloading) return;
		downloading = true;
		installing = true;
		actionError = null;
		try {
			await onInstallQueue(queue);
			if (disposed) return;
			modalOpen = false;
			releaseDependencies();
		} catch (e) {
			if (disposed) return;
			actionError = String(e ?? "Install failed");
			modalError = String(e ?? "Install failed");
		} finally {
			downloading = false;
			if (!disposed) installing = false;
		}
	}

	function handleCancelInstall() {
		installGeneration++;
		resolvingDeps = false;
		installing = downloading;
		modalOpen = false;
		modalError = null;
		releaseDependencies();
	}

	const modrinthTypePath = $derived(
		contentType === "resourcepacks"
			? "resourcepack"
			: contentType === "shaderpacks"
				? "shader"
				: "mod",
	);
</script>

<div class="market-detail">
	<div class="market-detail-header">
		<button type="button" class="market-detail-close" onclick={onClose}>
			<Icon name="ui:chevron-left" size={16} />
			{t("market.detail.backToCatalog")}
		</button>
		{#if detail.loading}
			<span class="market-detail-loading" aria-hidden="true">
				<span
					class="sk-block sk-delayed"
					style="width: 132px; height: 12px;"
				></span>
			</span>
			<span class="sk-sr-only" role="status"
				>{t("market.detail.loadingDetails")}</span
			>
		{/if}
	</div>

	<div class="market-detail-scroll">
		<div class="market-detail-columns">
			<div class="market-detail-hero">
				<div class="market-detail-icon">
					{#if iconSrc}
						<img
							src={iconSrc}
							alt={project.title}
							loading="lazy"
							decoding="async"
							onerror={() => {
								if (showPrimary) failedPrimary = iconSrc;
								else failedRemote = iconSrc;
							}}
						/>
					{:else}
						<MoonlightLogo />
					{/if}
				</div>

				<div class="market-detail-identity">
					<h2 class="market-detail-title">{project.title}</h2>
					{#if project.installed?.pack_name != null}
						<p>
							{t("modpack.providedBy", {
								pack: project.installed.pack_name,
							})}
						</p>
						{#if project.installed.pack_modified}<p>
								{t("modpack.modified")}
							</p>{/if}
						{#if isPackProtected(project.installed)}<p>
								{t("modpack.protected")}
							</p>{/if}
					{/if}
					<p class="market-detail-author">
						{t("market.detail.by")}
						{author || t("market.detail.unknownAuthor")}
					</p>
				</div>
			</div>

			<aside
				class="market-detail-sidebar"
				aria-label={t("market.detail.projectInfo")}
			>
				{#if source !== "local"}
					<div class="market-detail-stats">
						<div class="market-detail-stat">
							<span class="market-detail-stat-label"
								>{t("market.detail.downloads")}</span
							>
							<span class="market-detail-stat-value"
								>{formatNumber(project.downloadCount)}</span
							>
						</div>
					</div>
				{/if}

				{#if source !== "local" || canManageVersions}
					<div class="market-detail-version">
						{#if detail.error}
							<p class="market-detail-action-error" role="alert">
								{detail.error}
							</p>
						{/if}
						{#if detail.loading}
							<div
								class="market-detail-version-skeleton sk-delayed"
								aria-hidden="true"
							>
								<span
									class="sk-block sk-line sk-line-sm"
									style="width: 42%"
								></span>
								<span
									class="sk-block"
									style="width: 100%; height: 36px; border-radius: var(--border-radius-sm);"
								></span>
								<span
									class="sk-block"
									style="width: 100%; height: 30px; border-radius: var(--border-radius-sm);"
								></span>
							</div>
							<span class="sk-sr-only" role="status"
								>{t("market.detail.loadingVersions")}</span
							>
						{:else if detail.versions.length === 0}
							<span class="market-detail-version-loading">
								{t("market.detail.noVersions")}
							</span>
						{:else}
							<div class="market-detail-version-row">
								<span class="market-detail-version-label"
									>{t("market.detail.selectedVersion")}</span
								>
								<Select searchable
									value={selectedVersion?.id ?? ""}
									options={versionOptions}
									placeholder={t(
										"market.detail.selectVersion",
									)}
									onchange={(value) => {
										const version = detail.versions.find(
											(v) => v.id === value,
										);
										if (version) onVersionSelect(version);
									}}
								/>
							</div>
						{/if}
						{#if canManageVersions}
							<div class="version-management">
								<button
									type="button"
									class="market-detail-btn secondary"
									disabled={localActionsDisabled ||
										installing ||
										resolvingDeps ||
										detail.loading}
									onclick={onRefreshVersions}
								>
									<Icon name="ui:refresh" size={14} />{t(
										"market.modVersions.check",
									)}
								</button>
								{#if hasUpdate}
									<button
										type="button"
										class="market-detail-btn primary"
										disabled={versionActionsDisabled}
										onclick={updateLatest}
									>
										<Icon name="ui:download" size={14} />{t(
											"market.modVersions.updateTo",
											{
												version:
													latestVersion!
														.versionNumber,
											},
										)}
									</button>
								{:else if latestVersion?.isInstalled && !detail.loading}
									<p class="version-hint">
										{t("market.modVersions.upToDate")}
									</p>
								{/if}
								{#if selectedVersion && !selectedVersion.isInstalled && isVersionCompatible(selectedVersion)}
									<button
										type="button"
										class="market-detail-btn secondary"
										disabled={versionActionsDisabled}
										onclick={handleInstall}
									>
										{t("market.modVersions.change")}
									</button>
								{/if}
								<p class="version-hint">
									{t("market.modVersions.replaceHint")}
								</p>
							</div>
						{/if}
					</div>
				{/if}
				{#if ownInstalledMod && !canManageVersions}
					<p class="version-hint">
						{t("market.modVersions.unidentified")}
					</p>
				{/if}

				<div class="market-detail-actions">
					{#if project.installed}
						{#if source === "local"}
							<span class="market-detail-installed-label">
								{project.installed.version
									? `v${project.installed.version}`
									: t("market.detail.installedLabel")}
							</span>
							{#if contentType === "mods"}
								<button
									type="button"
									class="market-detail-btn secondary market-toggle-action"
									class:market-enable-action={project.disabled}
									class:market-disable-action={!project.disabled}
									disabled={localActionsDisabled ||
										isPackProtected(project.installed)}
									onclick={onToggleEnabled}
								>
									{project.disabled
										? t("market.detail.enable")
										: t("market.detail.disable")}
								</button>
							{:else}
								<p class="market-detail-installed-label">
									{t("market.manage.packHint")}
								</p>
							{/if}
							<button
								type="button"
								class="market-detail-btn danger"
								disabled={localActionsDisabled ||
									isPackProtected(project.installed)}
								onclick={onUninstall}
							>
								{t("market.detail.uninstall")}
							</button>
						{:else}
							<span class="market-detail-installed-label">
								{t("market.detail.installedLabel")}
							</span>
						{/if}
					{:else if selectedVersion}
						<button
							type="button"
							class="market-detail-btn primary"
							disabled={installing ||
								(contentType !== "mods" &&
									!selectedVersion.primaryFileUrl &&
									project.source !== "curseforge")}
							onclick={handleInstall}
						>
							{#if installing}
								<Loading size={14} />
							{/if}
							{t("market.detail.install")}
						</button>
					{/if}
				</div>

				{#if actionError || (source === "local" && localActionError)}
					<p class="market-detail-action-error" role="alert">
						{actionError || localActionError}
					</p>
				{/if}

				<MarketProjectInfo {project} {detail} {contentType} />
			</aside>

			<div class="market-detail-content">
				{#if project.description}
					<p class="market-detail-description">
						{project.description}
					</p>
				{/if}

				{#if bodySource || curseforgeBodySource}
					<div class="market-detail-readme">
						<h4 class="market-detail-section-title">
							{t("market.detail.readme")}
						</h4>
						{#if project.source === "curseforge"}
							<HtmlRenderer
								source={curseforgeBodySource}
								onLinkClick={openUrl}
							/>
						{:else}
							<MarkdownRenderer
								source={bodySource}
								baseUrl={readmeBaseUrl}
								onLinkClick={openUrl}
							/>
						{/if}
					</div>
				{:else if detail.loading}
					<div
						class="market-detail-readme-skeleton sk-delayed"
						aria-hidden="true"
					>
						<span class="sk-block sk-line-lg" style="width: 32%"
						></span>
						{#each ["92%", "86%", "96%", "74%", "88%", "60%"] as width, index (index)}
							<span class="sk-block sk-line" style:width></span>
						{/each}
					</div>
				{/if}
			</div>
		</div>
	</div>
</div>

<MarketDependenciesModal
	bind:open={modalOpen}
	projectTitle={project.title}
	replacing={canManageVersions}
	tree={depTree}
	conflicts={depConflicts}
	{installedProjectIds}
	resolving={resolvingDeps}
	{downloading}
	error={modalError}
	onConfirm={handleConfirmInstall}
	onCancel={handleCancelInstall}
	onclose={handleCancelInstall}
	onHideDownload={() => (modalOpen = false)}
/>

<style>
	.version-management {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 10px;
	}
	.version-hint {
		margin: 4px 0;
		font-size: 0.75rem;
		line-height: 1.5;
		color: var(--text-secondary);
	}
	.market-detail-version-loading {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		font-size: 0.78rem;
		color: var(--text-secondary);
		padding: 10px;
		background: var(--surface-input);
		border: 1px dashed var(--border);
		border-radius: var(--border-radius-sm);
	}

	.market-detail-version-skeleton {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.market-detail-readme-skeleton {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding-top: 20px;
		border-top: 1px solid var(--border);
	}

	.market-detail-installed-label {
		flex: 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 8px 12px;
		font-size: 0.78rem;
		font-weight: 700;
		color: var(--color-success);
		background: color-mix(in srgb, var(--color-success) 8%, transparent);
		border: var(--border-width) solid
			color-mix(in srgb, var(--color-success) 25%, transparent);
		border-radius: var(--border-radius-sm);
		letter-spacing: 0.3px;
	}

	.market-detail-action-error {
		color: var(--color-error);
		font-size: 0.75rem;
		margin: 0;
		text-align: center;
		overflow-wrap: anywhere;
	}

	.market-detail-loading {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text-secondary);
		font-size: 0.75rem;
	}

	button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 3px;
	}

	@media (prefers-reduced-motion: reduce) {
		button {
			transition: none;
		}
	}
</style>
