import { invoke } from "@tauri-apps/api/core";

const key = "moonlight.hideOfflineWarning";
export const warning = $state({
	hidden: typeof localStorage !== "undefined" && localStorage.getItem(key) === "1",
	open: false,
	checking: false,
});

export function hideWarning(hidden: boolean) {
	warning.hidden = hidden;
	localStorage.setItem(key, hidden ? "1" : "0");
}

let resolveLaunch: ((allowed: boolean) => void) | undefined;

export function finishWarning(allowed: boolean) {
	warning.open = false;
	resolveLaunch?.(allowed);
	resolveLaunch = undefined;
}

export async function retryConnection() {
	const current = resolveLaunch;
	warning.checking = true;
	const online = await invoke<boolean>("download_service_available").catch(() => false);
	if (current !== resolveLaunch) return;
	warning.checking = false;
	if (online) finishWarning(true);
	else warning.open = true;
}

export function confirmLaunch(): Promise<boolean> {
	if (resolveLaunch) return Promise.resolve(false);
	if (warning.hidden) return Promise.resolve(true);
	return new Promise((resolve) => {
		resolveLaunch = resolve;
		void retryConnection();
	});
}
