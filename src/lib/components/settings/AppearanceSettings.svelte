<script lang="ts">
	import { t } from "$lib/i18n";
	import DockPicker from "./DockPicker.svelte";
	import ToggleSwitch from "$lib/components/ui/ToggleSwitch.svelte";
	import { appearance, setQuickActionsDisabled } from "$lib/state/appearanceState.svelte";
	import { floatingEdges, floatingSizes, isSidebarPositionLocked, libraryActionPositions, libraryViews, setFloatingSidebarLength, setSidebarFloating, setSidebarPositionLocked, updateWorkspaceAppearance, workspaceAppearance } from "$lib/state/workspaceAppearance.svelte";
	import {
		sidebarLayout,
		setSidebarPlacement,
		cellOf,
		placementOf,
		type SidebarCell,
	} from "$lib/state/sidebarLayoutState.svelte";
	import {
		panelLayout,
		setGamePanelDock,
		setPanelOrientationLocked,
		type GamePanelDock,
	} from "$lib/state/panelLayoutState.svelte";
	const SIDEBAR_CELLS: SidebarCell[] = [
		"top-start",
		"top-end",
		"bottom-start",
		"bottom-end",
		"left",
		"right",
	];
	const GAME_DOCKS: GamePanelDock[] = [
		"top-start",
		"top-end",
		"bottom-start",
		"bottom-end",
	];
	/** Сетка 4×4: края по половине, боковые панели занимают середину. */
	const GAME_AREAS: Record<GamePanelDock, string> = {
		"top-start": "1 / 1 / 2 / 3",
		"top-end": "1 / 3 / 2 / 5",
		"bottom-start": "4 / 1 / 5 / 3",
		"bottom-end": "4 / 3 / 5 / 5",
	};
	const SIDEBAR_AREAS: Record<SidebarCell, string> = {
		"top-start": "1 / 1 / 2 / 3",
		"top-end": "1 / 3 / 2 / 5",
		left: "2 / 1 / 4 / 2",
		right: "2 / 4 / 4 / 5",
		"bottom-start": "4 / 1 / 5 / 3",
		"bottom-end": "4 / 3 / 5 / 5",
	};
	const sidebarDockCells = $derived(
		SIDEBAR_CELLS.map((value) => ({
			value,
			label: t(`settings.launcher.appearance.gameDocks.${value}`),
			area: SIDEBAR_AREAS[value],
		})),
	);
	const floatingDockCells = $derived(floatingEdges.map((value) => ({
		value,
		label: t(`settings.launcher.appearance.docks.${value}`),
		area: value === "top" ? "1 / 1 / 2 / 5" : value === "bottom" ? "4 / 1 / 5 / 5" : SIDEBAR_AREAS[value],
	})));
	const sidebarCell = $derived(
		cellOf(sidebarLayout.dock, sidebarLayout.align),
	);
	const sidebarPositionLocked = $derived(isSidebarPositionLocked());
	const floatingAcross = $derived(workspaceAppearance.edge === "top" || workspaceAppearance.edge === "bottom");
	const lengthKey = $derived(floatingAcross ? "horizontalLength" : "verticalLength");
	const length = $derived(workspaceAppearance[lengthKey]);

	function setPlacement(cell: string) {
		if (workspaceAppearance.floating) {
			const edge = floatingEdges.find((edge) => edge === cell);
			if (edge && edge !== workspaceAppearance.edge) updateWorkspaceAppearance({ edge, offset: 0.5 });
		} else {
			const { dock, align } = placementOf(cell as SidebarCell);
			setSidebarPlacement(dock, align);
		}
	}
	const gameDockCells = $derived(
		GAME_DOCKS.map((value) => ({
			value,
			label: t(`settings.launcher.appearance.gameDocks.${value}`),
			area: GAME_AREAS[value],
		})),
	);
</script>

<div class="settings-controls">
	<section class="settings-card" aria-labelledby="workspace-options-title">
		<h3 class="settings-card-title" id="workspace-options-title">{t("workspace.title")}</h3>
		<div class="option-grid">
			{@render choice("workspace.libraryView", libraryViews, workspaceAppearance.libraryView, (libraryView) => updateWorkspaceAppearance({ libraryView }))}
			{@render choice("workspace.libraryActions", libraryActionPositions, workspaceAppearance.libraryActions, (libraryActions) => updateWorkspaceAppearance({ libraryActions }))}
		</div>
		{@render toggle("workspace.doubleClickLaunch", workspaceAppearance.doubleClickLaunch, (doubleClickLaunch) => updateWorkspaceAppearance({ doubleClickLaunch }))}
		<div class="ap-field">
			<label class="ap-label check">
				<ToggleSwitch checked={workspaceAppearance.floating}
							onchange={(event) => setSidebarFloating(event.currentTarget.checked)} />
				{t("workspace.floating")}
			</label>
			<span class="ap-hint">{t("workspace.floatingHint")}</span>
		</div>
	<fieldset class="ap-field dock-controls" disabled={sidebarPositionLocked}>
		<span class="ap-label">
			<span>{t("settings.launcher.appearance.dockTitle")}</span>
		</span>
		<DockPicker
			id="sidebar-dock"
			label={t("settings.launcher.appearance.dockTitle")}
			value={workspaceAppearance.floating ? workspaceAppearance.edge : sidebarCell}
			options={workspaceAppearance.floating ? floatingDockCells : sidebarDockCells}
			columns={4}
			rows={4}
			onchange={setPlacement}
		/>
		{#if !workspaceAppearance.floating}<span class="ap-hint">
			{t("settings.launcher.appearance.dockHint")}
		</span>{/if}
	</fieldset>
		{#if workspaceAppearance.floating}
			<fieldset class="option-grid dock-controls" disabled={sidebarPositionLocked || panelLayout.locked}>
				{@render choice("workspace.size", floatingSizes, workspaceAppearance.size, (size) => updateWorkspaceAppearance({ size }))}
				<label class="ap-field">
					<span class="ap-label">{t(floatingAcross ? "workspace.panelWidth" : "workspace.panelHeight")} <span>{length}%</span></span>
					<input type="range" min="30" max="100" value={length} class="qm-range-input"
						style:--range-fill={`${(length - 30) / 70 * 100}%`}
						oninput={(event) => setFloatingSidebarLength(floatingAcross ? "horizontal" : "vertical", event.currentTarget.valueAsNumber)} />
				</label>
			</fieldset>
		{/if}
		{@render toggle(workspaceAppearance.floating ? "workspace.lockFloatingPosition" : "workspace.lockSidebarPosition", sidebarPositionLocked, setSidebarPositionLocked)}
		{@render toggle("workspace.showSidebarLock", workspaceAppearance.showSidebarLock, (showSidebarLock) => updateWorkspaceAppearance({ showSidebarLock }))}

	<div class="ap-field">
		<span class="ap-label"
			><span>{t("settings.launcher.appearance.gameDockTitle")}</span
			></span
		>
		<DockPicker
			id="game-panel-dock"
			label={t("settings.launcher.appearance.gameDockTitle")}
			value={panelLayout.gameDock}
			options={gameDockCells}
			columns={4}
			rows={4}
			onchange={(value) => setGamePanelDock(value)}
		/>
		<span class="ap-hint"
			>{t("settings.launcher.appearance.gameDockHint")}</span
		>
	</div>
		{@render toggle("settings.launcher.appearance.disableInstanceQuickActions", appearance.quickActionsDisabled, setQuickActionsDisabled, true)}
		{@render toggle("settings.launcher.appearance.lockPanels", panelLayout.locked, setPanelOrientationLocked, true)}
	</section>
</div>

{#snippet toggle(key: string, checked: boolean, change: (checked: boolean) => void, showHint = false)}
	<label class="ap-label check">
		<ToggleSwitch {checked} onchange={(event) => change(event.currentTarget.checked)} />
		<span>{t(key)}
			{#if showHint}<span class="ap-hint">{t(`${key}Hint`)}</span>{/if}
		</span>
	</label>
{/snippet}

{#snippet choice<T extends string>(label: string, values: readonly T[], value: T, change: (value: T) => void)}
	<label class="ap-field">
		<span class="ap-label">{t(label)}</span>
		<select {value} onchange={(event) => {
			const selected = values.find((option) => option === event.currentTarget.value);
			if (selected !== undefined) change(selected);
		}}>
			{#each values as option}<option value={option}>{t(`workspace.options.${option}`)}</option>{/each}
		</select>
	</label>
{/snippet}

<style>
	.ap-field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.dock-controls { border: 0; margin: 0; padding: 0; min-width: 0; }
	.dock-controls:disabled { opacity: .55; }
	.option-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr)); }
	.option-grid select {
		min-width: 0;
		min-height: 36px;
		padding: 4px 8px;
		border: 1px solid var(--border);
		border-radius: var(--launcher-control-radius);
		background: var(--bg-input);
		color: var(--text-primary);
		font: inherit;
	}
	.check { cursor: pointer; }

	/* Nombre y valor van juntos, sin separarse a los bordes. */
	.ap-label {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 0.82rem;
		color: var(--text-secondary);
	}

	.ap-hint {
		display: block;
		font-size: 0.7rem;
		line-height: 1.45;
		color: var(--text-muted);
	}
</style>
