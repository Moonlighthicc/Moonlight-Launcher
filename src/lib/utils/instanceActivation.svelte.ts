import { SvelteSet } from "svelte/reactivity";
import { isInstanceDownloading, playInstance } from "$lib/api/instancePlay";
import { instanceNav } from "$lib/state/instanceNavState.svelte";
import { showErrorParsed } from "$lib/state/state.svelte";
import { workspaceAppearance } from "$lib/state/workspaceAppearance.svelte";
import { InstState, type InstanceDto } from "$lib/types/types";

const repeatWindow = 480;
export const cardLaunchPending = new SvelteSet<string>();

function canLaunch(instance: InstanceDto) {
	return !cardLaunchPending.has(instance.uuid) && !isInstanceDownloading(instance)
		&& instance.status !== InstState.Starting && instance.status !== InstState.Started;
}

export async function launchFromCard(instance: InstanceDto) {
	if (!canLaunch(instance)) return;
	cardLaunchPending.add(instance.uuid);
	try { await playInstance(instance); }
	catch (error) { showErrorParsed(error); }
	finally { cardLaunchPending.delete(instance.uuid); }
}

export class InstanceActivation {
	armed = $state<string | null>(null);
	#timer: ReturnType<typeof setTimeout> | undefined;
	#deadline = 0;

	cancel = () => {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.armed = null;
	};

	activate(event: MouseEvent | KeyboardEvent, instance: InstanceDto, select: () => void, deferSelection = false) {
		if (event.defaultPrevented) return;
		if (!workspaceAppearance.doubleClickLaunch) {
			this.cancel();
			select();
			return;
		}
		if (event.detail > 2) return;
		const pointer = "detail" in event && event.detail > 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
		if (!pointer || !canLaunch(instance) || instanceNav.editActionGuard) {
			this.cancel();
			select();
			return;
		}
		const now = performance.now();
		const repeat = this.armed === instance.uuid && now <= this.#deadline;
		this.cancel();
		if (repeat) {
			void launchFromCard(instance);
			return;
		}
		this.armed = instance.uuid;
		this.#deadline = now + repeatWindow;
		const target = event.currentTarget;
		this.#timer = setTimeout(() => {
			this.cancel();
			if (deferSelection && target instanceof HTMLElement && target.isConnected) select();
		}, repeatWindow);
		// Sidebar rows stay mounted after navigation. Library cards don't.
		if (!deferSelection) select();
	}
}
