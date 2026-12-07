import { expect, test } from "bun:test";
import { floatingPositionFromDock, floatingSidebarDragOffset, floatingSidebarGeometry, floatingSidebarResizePercent, limitSidebarSize, sidebarDockSlideOffset, sidebarDropMarkers, sidebarGeometry, sidebarSizes } from "../../../src/lib/utils/sidebarResize.ts";

for (const axis of ["vertical", "horizontal"]) {
	const { min, compact, compactMax, threshold, normalMin, normal, max } = sidebarSizes[axis];
	test(`${axis} sidebar snaps to compact and can be resized in both modes`, () => {
		expect(sidebarGeometry(axis, compact)).toEqual({ compact: true, size: compact, scale: 1 });
		expect(sidebarGeometry(axis, -1).size).toBe(min);
		expect(sidebarGeometry(axis, threshold)).toEqual({ compact: true, size: compactMax, scale: 1 });
		expect(sidebarGeometry(axis, threshold + 1)).toMatchObject({ compact: false, size: normalMin });
		expect(sidebarGeometry(axis, max + 100).size).toBe(max);
		expect(limitSidebarSize(axis, max, true)).toBe(compactMax);
	});
	test(`${axis} sidebar limits card scaling to 15 percent`, () => {
		expect(sidebarGeometry(axis, normal).scale).toBe(1);
		expect(sidebarGeometry(axis, normalMin).scale).toBeGreaterThanOrEqual(0.85);
		expect(sidebarGeometry(axis, normalMin).scale).toBeLessThan(1);
	});
}

test("floating length changes the list space without scaling the controls", () => {
	for (const axis of ["vertical", "horizontal"]) {
		const short = floatingSidebarGeometry(axis, "medium", 1000, 40);
		const long = floatingSidebarGeometry(axis, "medium", 1000, 90);
		const large = floatingSidebarGeometry(axis, "large", 1000, 90);
		expect(short.length).toBeLessThan(long.length);
		expect(short).toMatchObject({ scale: long.scale, size: long.size });
		expect(large.scale).toBeGreaterThan(long.scale);
		expect(large.size).toBeGreaterThan(long.size);
		expect(floatingSidebarGeometry(axis, "large", 300, 30).length).toBe(272);
	}
});

test("detaching starts at the same edge and preserves horizontal alignment", () => {
	for (const edge of ["left", "right"]) {
		expect(floatingPositionFromDock(edge, "start")).toEqual({ edge, offset: 0.5 });
	}
	for (const edge of ["top", "bottom"]) {
		expect(floatingPositionFromDock(edge, "start")).toEqual({ edge, offset: 0 });
		expect(floatingPositionFromDock(edge, "end")).toEqual({ edge, offset: 1 });
	}
});

test("the floating panel uses its available travel rather than the full viewport", () => {
	expect(floatingSidebarDragOffset(0.5, 80, 1000, 840)).toBe(1);
	expect(floatingSidebarDragOffset(0.5, -80, 1000, 840)).toBe(0);
	expect(floatingSidebarDragOffset(0.25, 30, 1000, 1000)).toBe(0.25);
});

test("final resize length uses release coordinates and the original size at either end", () => {
	const start = { length: 600, available: 1000, minimum: 370, offset: 0.5, percent: 60 };
	expect(floatingSidebarResizePercent(start, 0)).toBe(60);
	expect(floatingSidebarResizePercent(start, 50)).toBe(70);
	expect(floatingSidebarResizePercent({ ...start, offset: 0.75 }, -75)).toBe(70);
	expect(floatingSidebarResizePercent(start, -500)).toBe(37);
	expect(floatingSidebarResizePercent(start, 500)).toBe(100);
	expect(floatingSidebarResizePercent({ ...start, available: 370 }, 50)).toBe(60);
});

test("floating mode uses one continuous drop target per horizontal edge and omits the current edge", () => {
	const markers = sidebarDropMarkers(1000, 700, { floatingEdge: "left" });
	for (const edge of ["top", "bottom"]) {
		const across = markers.filter((marker) => marker.edge === edge);
		expect(across).toHaveLength(1);
		expect(across[0].target).toBe(edge);
		expect(across[0].x).toBeLessThan(500);
		expect(across[0].x + across[0].width).toBeGreaterThan(500);
	}
	expect(markers.map(({ target }) => target)).toEqual(["right", "top", "bottom", "float"]);
	expect(sidebarDropMarkers(1000, 700, { floatingEdge: "bottom" }).map(({ target }) => target))
		.toEqual(["left", "right", "top", "float"]);
});

test("docked mode hides only the occupied target and keeps the mirrored half available", () => {
	for (const dockedCell of ["left", "right", "top-start", "top-end", "bottom-start", "bottom-end"]) {
		const targets = sidebarDropMarkers(1000, 700, { dockedCell }).map(({ target }) => target);
		expect(targets.sort()).toEqual(["bottom-end", "bottom-start", "float", "left", "right", "top-end", "top-start"]
			.filter((target) => target !== dockedCell));
	}
});

test("sidebar transfer slides in from the destination edge or mirrored half", () => {
	expect(sidebarDockSlideOffset("left")).toEqual({ x: -24, y: 0 });
	expect(sidebarDockSlideOffset("right")).toEqual({ x: 24, y: 0 });
	expect(sidebarDockSlideOffset("top")).toEqual({ x: 0, y: -24 });
	expect(sidebarDockSlideOffset("bottom")).toEqual({ x: 0, y: 24 });
	for (const edge of ["top", "bottom"]) {
		expect(sidebarDockSlideOffset(edge, "start")).toEqual({ x: -24, y: 0 });
		expect(sidebarDockSlideOffset(edge, "end")).toEqual({ x: 24, y: 0 });
	}
});
