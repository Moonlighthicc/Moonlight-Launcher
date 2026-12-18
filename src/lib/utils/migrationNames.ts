import {
	MAX_INSTANCE_NAME_LEN,
	isValidInstanceName,
	sanitizeInstanceName,
} from "./instanceName";

/** Reserve names across both existing instances and the current migration batch. */
export function suggestMigrationNames(
	names: string[],
	existing: string[],
): string[] {
	const used = new Set(existing.map((name) => name.toLowerCase()));
	return names.map((name) => {
		const base = sanitizeInstanceName(name);
		let candidate = base;
		let index = 2;
		while (used.has(candidate.toLowerCase())) {
			const suffix = ` (${index++})`;
			candidate =
				base.slice(0, MAX_INSTANCE_NAME_LEN - suffix.length).trimEnd() +
				suffix;
		}
		used.add(candidate.toLowerCase());
		return candidate;
	});
}

export function validMigrationNames(
	names: string[],
	existing: string[],
): boolean {
	const used = new Set(existing.map((name) => name.toLowerCase()));
	return (
		names.length > 0 &&
		names.every((name) => {
			const trimmed = name.trim();
			if (
				!isValidInstanceName(trimmed) ||
				used.has(trimmed.toLowerCase())
			)
				return false;
			used.add(trimmed.toLowerCase());
			return true;
		})
	);
}
