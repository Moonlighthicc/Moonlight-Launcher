import { sidebarLayout, type SidebarDock } from "./sidebarLayoutState.svelte";
import { floatingPositionFromDock, type SidebarAxis } from "$lib/utils/sidebarResize";

export const floatingEdges = ["left", "right", "top", "bottom"] as const;
export const floatingSizes = ["small", "medium", "large"] as const;
export const libraryViews = ["covers", "list"] as const;
export const libraryActionPositions = ["start", "end"] as const;

export function floatingAlign(edge: SidebarDock, offset: number) {
	return (edge === "top" || edge === "bottom") && offset > 0.5 ? "end" : "start";
}

interface WorkspaceAppearance {
	floating: boolean;
	doubleClickLaunch: boolean;
	showSidebarLock: boolean;
	sidebarLocked: boolean;
	floatingLocked: boolean;
	edge: SidebarDock;
	offset: number;
	size: (typeof floatingSizes)[number];
	verticalWidth: number;
	verticalLength: number;
	horizontalLength: number;
	libraryView: (typeof libraryViews)[number];
	libraryActions: (typeof libraryActionPositions)[number];
}

const key = "moonlight.workspaceAppearance.v1";
const defaults: WorkspaceAppearance = {
	floating: false,
	doubleClickLaunch: true,
	showSidebarLock: true,
	sidebarLocked: false,
	floatingLocked: false,
	edge: "left",
	offset: 0.5,
	size: "medium",
	verticalWidth: 70,
	verticalLength: 76,
	horizontalLength: 88,
	libraryView: "covers",
	libraryActions: "end",
};

function choice<T extends string>(choices: readonly T[], value: unknown, fallback: T): T {
	return choices.find((item) => item === value) ?? fallback;
}

function lengthPreference(value: unknown, fallback: number) {
	return typeof value === "number" && Number.isFinite(value) ? Math.min(100, Math.max(30, Math.round(value))) : fallback;
}

function load(): WorkspaceAppearance {
	try {
		const saved = JSON.parse(localStorage.getItem(key) ?? "null");
		return {
			floating: saved?.floating === true,
			doubleClickLaunch: saved?.doubleClickLaunch !== false,
			showSidebarLock: saved?.showSidebarLock !== false,
			sidebarLocked: saved?.sidebarLocked === true,
			floatingLocked: saved?.floatingLocked === true,
			edge: choice(floatingEdges, saved?.edge, defaults.edge),
			offset: Number.isFinite(saved?.offset) ? Math.min(1, Math.max(0, saved.offset)) : defaults.offset,
			size: choice(floatingSizes, saved?.size, defaults.size),
			verticalWidth: Number.isFinite(saved?.verticalWidth) ? Math.min(100, Math.max(70, saved.verticalWidth)) : defaults.verticalWidth,
			verticalLength: lengthPreference(saved?.verticalLength, defaults.verticalLength),
			horizontalLength: lengthPreference(saved?.horizontalLength, defaults.horizontalLength),
			libraryView: choice(libraryViews, saved?.libraryView, defaults.libraryView),
			libraryActions: choice(libraryActionPositions, saved?.libraryActions, defaults.libraryActions),
		};
	} catch {
		return { ...defaults };
	}
}

export const workspaceAppearance = $state(load());

export function isSidebarPositionLocked() {
	return workspaceAppearance.floating ? workspaceAppearance.floatingLocked : workspaceAppearance.sidebarLocked;
}

export function setSidebarPositionLocked(locked: boolean) {
	updateWorkspaceAppearance(workspaceAppearance.floating ? { floatingLocked: locked } : { sidebarLocked: locked });
}

export function setSidebarFloating(floating: boolean) {
	if (workspaceAppearance.floating === floating) return;
	updateWorkspaceAppearance(floating ? { floating, ...floatingPositionFromDock(sidebarLayout.dock, sidebarLayout.align) } : { floating });
}

export function setFloatingSidebarLength(axis: SidebarAxis, percent: number) {
	const key = axis === "horizontal" ? "horizontalLength" : "verticalLength";
	const length = lengthPreference(percent, workspaceAppearance[key]);
	if (length !== workspaceAppearance[key]) updateWorkspaceAppearance({ [key]: length });
}

export function updateWorkspaceAppearance(patch: Partial<WorkspaceAppearance>) {
	Object.assign(workspaceAppearance, patch);
	try { localStorage.setItem(key, JSON.stringify(workspaceAppearance)); }
	catch { /* The choices still apply for this session. */ }
}
