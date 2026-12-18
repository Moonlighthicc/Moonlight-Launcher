import { expect, test } from "bun:test";
import {
	suggestMigrationNames,
	validMigrationNames,
} from "../../../src/lib/utils/migrationNames.ts";

test("migration names avoid existing and batch collisions within the length limit", () => {
	const long = "A".repeat(24);
	const names = suggestMigrationNames(
		[long, long, "Survival", "Survival"],
		[long, "Survival", "Survival (2)"],
	);
	expect(names).toEqual([
		"A".repeat(20) + " (2)",
		"A".repeat(20) + " (3)",
		"Survival (3)",
		"Survival (4)",
	]);
	expect(validMigrationNames(names, [long, "Survival", "Survival (2)"])).toBe(
		true,
	);
});

test("migration validates edited names and normalized duplicates", () => {
	for (const names of [
		[],
		[""],
		["../world"],
		["world", " world "],
		["Existing"],
	]) {
		expect(validMigrationNames(names, ["Existing"])).toBe(false);
	}
	expect(validMigrationNames(["World", "Modded"], ["Existing"])).toBe(true);
});

test("Windows migration keeps every target unique and portable", () => {
	const names = suggestMigrationNames(
		["World", "WORLD", "aux.dat", "A".repeat(23) + ".4", "NUL"],
		["world"],
	);
	expect(names).toEqual([
		"World (2)",
		"WORLD (3)",
		"_aux.dat",
		"A".repeat(23),
		"_NUL",
	]);
	expect(validMigrationNames(names, ["world"])).toBe(true);
	for (const invalid of ["Pack 1я", "nul.txt", "com1", "pack.", "World"])
		expect(validMigrationNames([invalid], ["world"])).toBe(false);
});
