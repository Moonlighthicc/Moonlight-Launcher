import { build } from 'vite';

// On Windows the Vite/Rolldown process can remain alive after all build hooks
// and the static adapter have finished. Only exit successfully once Vite's
// build promise has resolved; errors still fail the Tauri build hook.
try {
	await build();
	process.exit(0);
} catch (error) {
	console.error(error);
	process.exit(1);
}
