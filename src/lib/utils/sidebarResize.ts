import type { SidebarAlign, SidebarCell, SidebarDock } from "../state/sidebarLayoutState.svelte";

export const sidebarSizes = {
	vertical: { min: 60, compact: 70, compactMax: 100, threshold: 135, normalMin: 180, normal: 260, max: 420 },
	horizontal: { min: 56, compact: 66, compactMax: 86, threshold: 104, normalMin: 148, normal: 176, max: 244 },
} as const;

export type SidebarAxis = keyof typeof sidebarSizes;

export const floatingPanelScales = { small: 0.86, medium: 1, large: 1.22 } as const;
export const floatingPanelMargin = 14;

export function floatingPositionFromDock(dock: SidebarDock, align: SidebarAlign) {
	return { edge: dock, offset: dock === "left" || dock === "right" ? 0.5 : align === "start" ? 0 : 1 };
}

export const sidebarDragThreshold = 8;

/** Enter from the destination edge, including the mirrored half of a horizontal dock. */
export function sidebarDockSlideOffset(dock: SidebarDock, mirroredSide?: SidebarAlign, distance = 24) {
	if (mirroredSide) return { x: mirroredSide === "start" ? -distance : distance, y: 0 };
	switch (dock) {
		case "left": return { x: -distance, y: 0 };
		case "right": return { x: distance, y: 0 };
		case "top": return { x: 0, y: -distance };
		case "bottom": return { x: 0, y: distance };
	}
}

export function floatingSidebarDragOffset(offset: number, delta: number, available: number, length: number) {
	const travel = available - length;
	return travel <= 0 ? offset : Math.min(1, Math.max(0, offset + delta / travel));
}

export function floatingSidebarResizePercent(start: { length: number; percent: number; offset: number; available: number; minimum: number }, delta: number) {
	if (delta === 0 || start.minimum >= start.available) return start.percent;
	const fromStart = start.offset > 0.5;
	const weight = fromStart ? start.offset : 1 - start.offset;
	const length = start.length + delta * (fromStart ? -1 : 1) / weight;
	const min = Math.max(30, Math.ceil(start.minimum / start.available * 100));
	return Math.min(100, Math.max(min, Math.round(length / start.available * 100)));
}

export function floatingSidebarGeometry(axis: SidebarAxis, preset: keyof typeof floatingPanelScales, viewportLength: number, percent: number) {
	const scale = floatingPanelScales[preset];
	const available = Math.max(0, viewportLength - floatingPanelMargin * 2);
	const minimum = Math.min(available, Math.round((axis === "horizontal" ? 370 : 280) * scale));
	const length = Math.min(available, Math.max(minimum, Math.round(available * percent / 100)));
	return { compact: true, size: Math.round(sidebarSizes[axis].compact * scale), scale, available, minimum, length };
}

export function limitSidebarSize(axis: SidebarAxis, size: number, compactOnly = false) {
	const { min, compactMax, max } = sidebarSizes[axis];
	return Math.max(min, Math.min(compactOnly ? compactMax : max, Math.round(size)));
}

export function sidebarGeometry(axis: SidebarAxis, requested: number, compactOnly = false) {
	const limits = sidebarSizes[axis];
	const compact = compactOnly || requested <= limits.threshold;
	const size = compact
		? limitSidebarSize(axis, requested, true)
		: Math.max(limits.normalMin, limitSidebarSize(axis, requested));
	const scale = Math.min(1, Math.max(0.85, size / (compact ? limits.compact : limits.normal)));
	return { compact, size, scale };
}

export type SidebarDropTarget = SidebarCell | "top" | "bottom" | "float";

export type SidebarDropMarker = {
	target: SidebarDropTarget;
	edge: SidebarDock | "center";
	x: number;
	y: number;
	width: number;
	height: number;
};

export function sidebarDropMarkers(width: number, height: number, origin: { floatingEdge: SidebarDock } | { dockedCell: SidebarCell }): SidebarDropMarker[] {
	if (width <= 0 || height <= 0) return [];
	const inset = Math.min(8, width / 20, height / 20);
	const gap = Math.min(12, width / 20, height / 20);
	const across = Math.min((width - 2 * inset - gap) / 2, width * 0.32);
	const sideStart = inset + Math.min(40, width / 6, height / 6) + gap;
	const down = Math.min(height - 2 * sideStart, height * 0.58);
	const thickness = Math.min(50, width / 6, height / 6, (height - down) / 2 - inset - gap);
	const centerWidth = Math.min(200, width - 2 * sideStart);
	const centerHeight = Math.min(38, down);
	const markers: SidebarDropMarker[] = [];
	const floating = "floatingEdge" in origin;
	function add(target: SidebarDropTarget, edge: SidebarDropMarker["edge"], x: number, y: number, w: number, h: number) {
		const occupied = floating ? edge === origin.floatingEdge : target === origin.dockedCell;
		if (!occupied && w > 0 && h > 0) markers.push({ target, edge, x, y, width: w, height: h });
	}
	add("left", "left", 0, (height - down) / 2, thickness, down);
	add("right", "right", width - thickness, (height - down) / 2, thickness, down);
	const left = width / 2 - gap / 2 - across;
	if (floating) {
		add("top", "top", left, 0, 2 * across + gap, thickness);
		add("bottom", "bottom", left, height - thickness, 2 * across + gap, thickness);
	} else {
		for (const [align, x] of [["start", left], ["end", width / 2 + gap / 2]] as const) {
			add(`top-${align}`, "top", x, 0, across, thickness);
			add(`bottom-${align}`, "bottom", x, height - thickness, across, thickness);
		}
	}
	add("float", "center", (width - centerWidth) / 2, (height - centerHeight) / 2, centerWidth, centerHeight);
	return markers;
}
