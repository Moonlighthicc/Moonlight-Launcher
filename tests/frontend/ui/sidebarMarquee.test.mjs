import { expect, test } from "bun:test";
import { sidebarMarqueeMotion } from "../../../src/lib/utils/sidebarMarquee.ts";

test("the nickname uses the same sliding motion as instance titles at a slower tempo", () => {
	const instance = sidebarMarqueeMotion(-50);
	const profile = sidebarMarqueeMotion(-50, 1.25);
	expect(profile.keyframes).toEqual(instance.keyframes);
	expect(profile.duration).toBe(instance.duration * 1.25);
	expect(profile.keyframes.map(({ transform }) => transform)).toEqual([
		"translateX(0)",
		"translateX(0)",
		"translateX(-50px)",
		"translateX(-50px)",
		"translateX(0)",
	]);
	expect(sidebarMarqueeMotion(-100, 1.25).duration).toBeGreaterThan(
		profile.duration,
	);
});
