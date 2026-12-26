<script lang="ts">
        import ModalBase from "$lib/components/layout/ModalBase.svelte";
        import InstanceImportStep from "$lib/components/instances/CreateInstanceModal/InstanceImportStep.svelte";
        import { onMount, onDestroy, tick } from "svelte";
        import { lazyComponent } from "$lib/utils/lazyComponent.svelte";
        import "../styles/App.css";
        import { launcherStore } from "$lib/state/state.svelte";
        import {
                getVersions,
                syncSettings,
                initEventListeners,
                destroyEventListeners,
        } from "$lib/api/launcherService";
        import type { InstanceDto } from "$lib/types/types";
        import OfflineWarning from "$lib/components/layout/OfflineWarning.svelte";
        import Sidebar from "$lib/components/layout/Sidebar/Sidebar.svelte";
        import SidebarCompact from "$lib/components/layout/Sidebar/SidebarCompact.svelte";
        import SidebarContextMenu from "$lib/components/layout/Sidebar/SidebarContextMenu.svelte";
        import DeleteInstanceModal from "$lib/components/layout/Sidebar/DeleteInstanceModal.svelte";
        import InstanceLibrary from "$lib/components/instances/InstanceLibrary.svelte";
        import { deleteInst } from "$lib/api/launcherService";
        import { pinInstance } from "$lib/api/cubicApi";
        import { instanceNav } from "$lib/state/instanceNavState.svelte";
        import InstanceView from "$lib/components/instances/InstanceView/InstanceView.svelte";
        import Drawer from "$lib/components/layout/Drawer.svelte";
        import NotificationContainer from "$lib/components/ui/NotificationContainer.svelte";
        import JreInstallPrompt from "$lib/components/ui/JreInstallPrompt.svelte";
        import InstanceViewSkeleton from "$lib/components/instances/InstanceView/InstanceViewSkeleton.svelte";
        import SettingsSkeleton from "$lib/components/settings/SettingsSkeleton.svelte";
        import InstanceDrawerSkeleton from "$lib/components/instances/InstanceDrawer/InstanceDrawerSkeleton.svelte";
        import AccountSetup from "$lib/components/layout/auth/AccountSetup.svelte";
        import { getAccountProvider } from "$lib/utils/accountProviders";
        import { updaterState } from "$lib/state/updaterState.svelte";
        import { startAutoUpdates } from "$lib/api/updaterServices";
        import Icon from "$lib/icons/Icon.svelte";
        import { t } from "$lib/i18n";
        import {
                applyTheme,
                importMoonTheme,
                THEME_EXTENSION,
        } from "$lib/api/themeManager";
        import { saveSettings } from "$lib/api/launcherService";
        import { showSuccess, showError } from "$lib/state/state.svelte";
        import { animDuration, windowSlide, WINDOW_EASING, WINDOW_ENTER_MS } from "$lib/utils/animations";
        import { floatingPanelMargin, floatingPositionFromDock, floatingSidebarDragOffset, floatingSidebarGeometry, floatingSidebarResizePercent, limitSidebarSize, sidebarDockSlideOffset, sidebarDragThreshold, sidebarDropMarkers, sidebarGeometry, sidebarSizes, type SidebarAxis, type SidebarDropTarget } from "$lib/utils/sidebarResize";
        import { floatingAlign, isSidebarPositionLocked, setFloatingSidebarLength, setSidebarFloating, setSidebarPositionLocked, updateWorkspaceAppearance, workspaceAppearance } from "$lib/state/workspaceAppearance.svelte";
        import {
                applyInterfaceScale,
                applyInterfaceDensity,
                applyInterfaceFont,
        } from "$lib/api/interfaceAppearance";
        import { interfacePreferences } from "$lib/utils/interfacePreferences";
        import { injectProjectFonts } from "$lib/fonts/projectFonts";
        import {
                isHorizontalDock,
                appendToPinOrder,
                removeFromPinOrder,
                orderInstances,
                setSidebarPlacement,
                cellOf,
                placementOf,
                sidebarLayout,
                type SidebarAlign,
                type SidebarDock,
        } from "$lib/state/sidebarLayoutState.svelte";
        import { panelLayout } from "$lib/state/panelLayoutState.svelte";
        import { appearance, applyAccentColor } from "$lib/state/appearanceState.svelte";

        $effect(() => applyAccentColor(appearance.accentColor));

        const logParams = $derived.by(() => {
                if (typeof window === "undefined") return null;
                const params = new URLSearchParams(window.location.search);
                const logId = params.get("log");
                if (!logId) return null;
                return {
                        instanceId: decodeURIComponent(logId),
                        instanceName: decodeURIComponent(params.get("name") || "Logs"),
                };
        });

        let selectedInstance = $state<InstanceDto | null>(null);
        const lastInstanceStorageKey = "moonlauncher:lastSelectedInstance";
        let pendingModpackName = $state<string | null>(null);
        let instanceMenu: ReturnType<typeof SidebarContextMenu> | undefined = $state();
        let deleteTarget: InstanceDto | null = $state(null);
        let deleteOpen = $state(false);

        function showLibrary() {
                const open = () => {
                        selectedInstance = null;
                        showProfileView = false;
                };
                if (!instanceNav.editActionGuard?.(open)) open();
        }

        function openInstance(instance: InstanceDto) {
                instanceNav.section = "detalles";
                selectedInstance = instance;
        }

        function editInstance(instance: InstanceDto) {
                editingInstance = instance;
                instanceEditorOpen = true;
        }

        function requestDelete(instance: InstanceDto) {
                deleteTarget = instance;
                deleteOpen = true;
        }

        async function confirmDelete() {
                if (deleteTarget && await deleteInst(deleteTarget.uuid)) deleteOpen = false;
        }

        async function setMenuPin(instance: InstanceDto, pinned: boolean) {
                await pinInstance(instance.uuid, pinned);
                if (pinned) {
                        appendToPinOrder(instance.uuid, orderInstances(launcherStore.loadedInstances)
                                .filter((item) => item.pinned && item.uuid !== instance.uuid)
                                .map((item) => item.uuid));
                } else removeFromPinOrder(instance.uuid);
        }
        let sidebarSize = $state<Record<SidebarAxis, number>>({
                vertical: sidebarSizes.vertical.normal,
                horizontal: sidebarSizes.horizontal.normal,
        });
        let sidebarSizesReady = $state(false);
        let resizeStart = $state<{ pointerId: number; coordinate: number; size: number } | null>(null);
        let quickMenuOpen = $state(false);
        let instanceEditorOpen = $state(false);
        let openCreateModal = $state(false);
        let showProfileView = $state(false);
        let createDialog = $state<{ acceptArchive: (path: string) => boolean }>();
        let dropPath = $state("");
        let dropOpen = $state(false);
        let dropBusy = $state(false);
        let dragPaths = $state<string[]>([]);
        const dragPack = $derived(dragPaths.find((path) => /\.(mrpack|zip)$/i.test(path)));
        function portalDrop(node: HTMLElement) {
                document.body.appendChild(node);
                return { destroy: () => node.remove() };
        }
        let isDragOver = $state(false);
        let editingInstance = $state<InstanceDto | null>(null);
        let showTutorial = $state(false);
        const settingsPanel = lazyComponent(
                () => import("$lib/components/settings/Settings.svelte"),
                () => quickMenuOpen,
                (error) => {
                        quickMenuOpen = false;
                        showError(t("errors.title"), String(error));
                },
        );
        const SettingsComponent = $derived(settingsPanel.component);


        const createPanel = lazyComponent(
                () =>
                        import("$lib/components/instances/CreateInstanceModal/CreateInstanceModal.svelte"),
                () => openCreateModal,
                (error) => {
                        openCreateModal = false;
                        showError(t("errors.title"), String(error));
                },
        );
        const CreateInstanceModal = $derived(createPanel.component);

        const editorPanel = lazyComponent(
                () =>
                        import("$lib/components/instances/InstanceDrawer/InstanceDrawer.svelte"),
                () => instanceEditorOpen,
                (error) => {
                        instanceEditorOpen = false;
                        showError(t("errors.title"), String(error));
                },
        );
        const InstanceDrawer = $derived(editorPanel.component);

        const profilePanel = lazyComponent(
                () => import("$lib/components/profiles/ProfileView.svelte"),
                () => showProfileView,
                (error) => {
                        showProfileView = false;
                        showError(t("errors.title"), String(error));
                },
        );
        const ProfileView = $derived(profilePanel.component);

        const tutorialPanel = lazyComponent(
                () => import("$lib/components/layout/welcome/welcome.svelte"),
                () => showTutorial,
                (error) => {
                        showTutorial = false;
                        showError(t("errors.title"), String(error));
                },
        );
        const Tutorial = $derived(tutorialPanel.component);

        let logError = $state("");
        const logPanel = lazyComponent(
                () => import("$lib/components/log/LogWindow.svelte"),
                () => logParams !== null,
                (error) => {
                        logError = String(error);
                },
        );
        const LogWindow = $derived(logPanel.component);

        const updatePanel = lazyComponent(
                () => import("$lib/components/ui/UpdateModal.svelte"),
                () => !logParams && updaterState.open,
                (error) => {
                        updaterState.open = false;
                        showError(t("errors.title"), String(error));
                },
        );
        const UpdateModal = $derived(updatePanel.component);

        const sidebarTransitionDuration = $derived(animDuration(0.35, 0.05));
        const interfaceScale = $derived(
                interfacePreferences(launcherStore.settings.interface_preferences)
                        .scale,
        );
        const interfaceDensity = $derived(
                interfacePreferences(launcherStore.settings.interface_preferences)
                        .density,
        );
        const interfaceFont = $derived(
                interfacePreferences(launcherStore.settings.interface_preferences).font,
        );

        $effect(() => {
                void applyInterfaceScale(interfaceScale).catch((error) => {
                        showError(t("settings.interface.scaleError"), String(error));
                });
        });

        $effect(() => {
                applyInterfaceDensity(interfaceDensity);
        });

        $effect(() => {
                applyInterfaceFont(interfaceFont);
        });
        onDestroy(() => {
                if (typeof document !== "undefined") applyInterfaceDensity("theme");
        });

        $effect(() => {
                if (typeof document === "undefined") return;
                const html = document.documentElement;
                const s = launcherStore.settings;
                html.toggleAttribute("data-reduce-motion", s.reduce_animations);
                html.toggleAttribute("data-no-blur", s.disable_blur_effects);
                html.toggleAttribute(
                        "data-no-infinite-animations",
                        s.disable_infinite_animations,
                );
                html.toggleAttribute(
                        "data-no-background-image",
                        s.disable_background_image,
                );
        });

        let unlistenDragDrop: (() => void) | undefined;
        let settingsReady = $state(false);
        let startupReady = $state(false);
        let destroyed = false;

        $effect(() => {
                if (logParams || !settingsReady || !launcherStore.settings.auto_updates) return;
                return startAutoUpdates();
        });

        onMount(async () => {
                if (!logParams) void setupDragDrop();
                injectProjectFonts();
                initEventListeners(logParams ? "logs" : "main");
                if (logParams) {
                        await syncSettings();
                        return;
                }

                try {
                        const saved = JSON.parse(localStorage.getItem("sidebarSizes") ?? "null");
                        const legacyCompact = localStorage.getItem("sidebarMode") === "compact";
                        for (const axis of ["vertical", "horizontal"] as const) {
                                sidebarSize[axis] = Number.isFinite(saved?.[axis])
                                        ? limitSidebarSize(axis, saved[axis])
                                        : sidebarSizes[axis][legacyCompact ? "compact" : "normal"];
                        }
                } catch {
                        /* Storage may be unavailable; startup must still continue. */
                }
                sidebarSizesReady = true;

                // Updates depend on settings, not on a successful instance/version scan.
                const settings = syncSettings()
                        .then(() => {
                                if (destroyed) return;
                                showTutorial =
                                        launcherStore.settings.show_tutorial ||
                                        !launcherStore.settings.license_accepted;
                                settingsReady = true;
                        })
                        .catch((error) => {
                                console.warn("Could not load startup settings", error);
                                if (!destroyed) settingsReady = true;
                        });
                // Installed versions are only needed by the downloader and instance
                // editor. Loading them here delays reopening after a game exits.
                const [, instancesResult] = await Promise.allSettled([settings, getVersions()]);
                if (destroyed) return;

                if (instancesResult.status === "fulfilled" && launcherStore.settings.restore_last_instance && !selectedInstance) {
                        try {
                                const uuid = localStorage.getItem(lastInstanceStorageKey);
                                const instance = launcherStore.loadedInstances.find((item) => item.uuid === uuid);
                                if (instance) openInstance(instance);
                        } catch {
                                /* Opening the launcher does not depend on local storage. */
                        }
                }
                startupReady = true;


        });

        onDestroy(() => {
                destroyed = true;
                destroyEventListeners();
                unlistenDragDrop?.();
        });

        $effect(() => {
                if (logParams || !startupReady) return;
                const uuid = launcherStore.settings.restore_last_instance ? selectedInstance?.uuid : null;
                try {
                        if (uuid) localStorage.setItem(lastInstanceStorageKey, uuid);
                        else localStorage.removeItem(lastInstanceStorageKey);
                } catch {
                        /* The current selection still works without local storage. */
                }
        });

        $effect(() => {
                const theme = launcherStore.settings.theme;
                void applyTheme(theme || "dark");
        });

        $effect(() => {
                if (!sidebarSizesReady || resizeStart) return;
                try {
                        localStorage.setItem("sidebarSizes", JSON.stringify(sidebarSize));
                } catch {
                        /* Resizing still works when storage is unavailable. */
                }
        });

        async function setupDragDrop() {
                try {
                        const { getCurrentWindow } =
                                await import("@tauri-apps/api/window");
                        if (destroyed) return;
                        const mainWindow = getCurrentWindow();
                        unlistenDragDrop = await mainWindow.onDragDropEvent((event) => {
                                if (destroyed) return;
                                if (event.payload.type === "enter") {
                                        const payload = event.payload as { paths: string[] };
                                        dragPaths = payload.paths ?? [];
                                        isDragOver =
                                                !dropBusy && dragPaths.length > 0 &&
                                                dragPaths.some(
                                                        (p) =>
                                                                /\.(mrpack|zip)$/i.test(p) ||
                                                                p.toLowerCase().endsWith(`.${THEME_EXTENSION}`),
                                                );
                                } else if (event.payload.type === "leave") {
                                        isDragOver = false;
                                        dragPaths = [];
                                } else if (event.payload.type === "drop") {
                                        isDragOver = false;
                                        const paths =
                                                event.payload.paths.length ? event.payload.paths : dragPaths;
                                        const themeFile = paths.find((p) => p.toLowerCase().endsWith(`.${THEME_EXTENSION}`));
                                        const archive = paths.find((path) => /\.(mrpack|zip)$/i.test(path));
                                        if (archive && !dropBusy) {
                                                if (!dropOpen && openCreateModal && createDialog?.acceptArchive(archive)) {
                                                        dragPaths = [];
                                                        return;
                                                }
                                                dropPath = archive;
                                                dropOpen = true;
                                        } else if (themeFile) {
                                                void handleThemeDrop(themeFile);
                                        }
                                        dragPaths = [];
                                }
                        });
                        if (destroyed) unlistenDragDrop();
                } catch (e) {
                        console.warn("Drag-drop not available:", e);
                }
        }

        async function handleThemeDrop(path: string) {
                try {
                        const entry = await importMoonTheme(path);
                        const id = `user:${entry.id}`;
                        const replacing = launcherStore.settings.theme === id;
                        launcherStore.settings.theme = id;
                        await Promise.all([saveSettings(), applyTheme(id, { force: replacing })]);
                        showSuccess(
                                t("themes.importSuccess"),
                                t("themes.importSuccessMessage"),
                        );
                } catch (e) {
                        showError(t("themes.importError"), String(e));
                }
        }

        // ---- Mover la barra lateral de borde (arrastrando un hueco de la lista o el rótulo) ----
        type FloatPosition = Pick<typeof workspaceAppearance, "edge" | "offset">;
        let panelPointer = $state<(FloatPosition & { id: number; x: number; y: number; floating: boolean; active: boolean }) | null>(null);
        let dropTarget = $state<SidebarDropTarget | null>(null);
        let panelDragOffset = $state<{ x: number; y: number } | null>(null);
        let preview = $state<FloatPosition | null>(null);
        const floating = $derived(dropTarget === "float" ? !workspaceAppearance.floating : workspaceAppearance.floating);
        const floatingPosition = $derived(preview ?? workspaceAppearance);
        const dock = $derived(preview?.edge ?? (floating ? workspaceAppearance.edge : sidebarLayout.dock));
        const navAlign = $derived(floating ? floatingAlign(dock, floatingPosition.offset)
                : preview ? (preview.offset > 0.5 ? "end" : "start") : sidebarLayout.align);
        const sidebarMovementLocked = $derived(panelLayout.locked || isSidebarPositionLocked());
        const sidebarLockLabel = $derived(t(workspaceAppearance.floating ? "workspace.lockFloatingPosition" : "workspace.lockSidebarPosition"));
        $effect(() => {
                if (panelPointer && (panelPointer.floating !== workspaceAppearance.floating || sidebarMovementLocked)) cancelPanelDrag();
        });
        $effect(() => {
                if (!panelPointer?.active) return;
                document.documentElement.classList.add("panel-dragging");
                return () => document.documentElement.classList.remove("panel-dragging");
        });
        const horizontalDock = $derived(isHorizontalDock(dock));

        // En ventanas estrechas la barra lateral desplegada no cabe (queda como un
        // amasijo de textos cortados), así que se muestra siempre la versión compacta.
        let narrowWindow = $state(false);
        $effect(() => {
                const query = window.matchMedia("(max-width: 650px)");
                narrowWindow = query.matches;
                const onChange = (event: MediaQueryListEvent) => {
                        narrowWindow = event.matches;
                };
                query.addEventListener("change", onChange);
                return () => query.removeEventListener("change", onChange);
        });
        const sidebarAxis = $derived(horizontalDock ? "horizontal" : "vertical");
        let appWidth = $state(0);
        let appHeight = $state(0);
        const dropMarkers = $derived(panelPointer?.active && !sidebarMovementLocked
                ? sidebarDropMarkers(appWidth, appHeight, panelPointer.floating
                        ? { floatingEdge: panelPointer.edge }
                        : { dockedCell: cellOf(panelPointer.edge, sidebarLayout.align) })
                : []);
        let lengthDrag = $state<{ pointer: number; coord: number; axis: SidebarAxis;
                start: Parameters<typeof floatingSidebarResizePercent>[0]; percent: number } | null>(null);
        $effect(() => {
                if (!workspaceAppearance.floating || sidebarMovementLocked) lengthDrag = null;
        });
        const floatingLengthKey = $derived(horizontalDock ? "horizontalLength" : "verticalLength");
        const floatingPercent = $derived(lengthDrag?.percent ?? workspaceAppearance[floatingLengthKey]);
        let draggedWidth = $state<number | null>(null);
        const baseFloat = $derived(floatingSidebarGeometry(sidebarAxis, workspaceAppearance.size,
                horizontalDock ? appWidth : appHeight, floatingPercent));
        const floatGeometry = $derived(horizontalDock ? baseFloat : {
                ...baseFloat, size: Math.round((draggedWidth ?? workspaceAppearance.verticalWidth) * baseFloat.scale)
        });
        const geometry = $derived(floating ? floatGeometry : sidebarGeometry(sidebarAxis,
                narrowWindow && sidebarSize[sidebarAxis] > sidebarSizes[sidebarAxis].threshold
                        ? sidebarSizes[sidebarAxis].compact
                        : sidebarSize[sidebarAxis], narrowWindow));
        const resizeDirection = $derived(dock === "right" || dock === "bottom" ? -1 : 1);
        let appEl: HTMLDivElement | undefined = $state();
        let sidebarEl: HTMLDivElement | undefined = $state();
        const draggingPanel = $derived(panelDragOffset !== null);
        const sidebarPlacement = $derived({
                dragging: draggingPanel,
                dock, align: navAlign, floating,
                offset: floating ? floatingPosition.offset : null,
                snapped: !!dropTarget,
        });
        let lastSidebarPlacement: typeof sidebarPlacement | undefined;
        let sidebarMove: Animation | undefined;

        $effect.pre(() => {
                const next = sidebarPlacement;
                const previous = lastSidebarPlacement;
                lastSidebarPlacement = next;
                const element = sidebarEl;
                const duration = animDuration(WINDOW_ENTER_MS);
                if (!duration) sidebarMove?.cancel();
                if (!element || !previous) return;
                if (next.dragging) {
                        if (previous.dock === next.dock && previous.align === next.align && previous.floating === next.floating) return;
                        const from = element.getBoundingClientRect();
                        sidebarMove?.cancel();
                        if (!duration) return;
                        const turn = isHorizontalDock(previous.dock) !== isHorizontalDock(next.dock);
                        const horizontal = isHorizontalDock(next.dock);
                        const angle = turn ? (horizontal ? 90 : -90) * ((horizontal ? next : previous).align === "end" ? -1 : 1) : 0;
                        void tick().then(() => {
                                if (!panelPointer?.active || !element.isConnected) return;
                                const to = element.getBoundingClientRect();
                                const x = from.left - to.left + (from.width - to.width) / 2;
                                const y = from.top - to.top + (from.height - to.height) / 2;
                                const scale = Math.min(1, (turn ? from.height : from.width) / to.width, (turn ? from.width : from.height) / to.height);
                                sidebarMove = element.animate([
                                        { transform: `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale})` },
                                        { transform: "none" },
                                ], { duration: duration * .8, easing: WINDOW_EASING });
                        });
                        return;
                }

                const sameEdge = previous.dock === next.dock && previous.floating === next.floating;
                if (previous.snapped && sameEdge && previous.align === next.align && previous.offset === next.offset) return;
                if (!previous.dragging && sameEdge && previous.align === next.align && previous.offset === next.offset) return;

                // Capture the visible bounds before the dragged panel returns to layout.
                const from = duration && (previous.dragging || !sameEdge || next.floating) ? element.getBoundingClientRect() : null;
                sidebarMove?.cancel();
                // A new edge can turn the full window width into the sidebar's thickness.
                // Settle that layout immediately; only the position should animate.
                if (!sameEdge) element.setAttribute("data-sidebar-placing", "");
                let pending = true;
                void tick().then(() => {
                        if (!pending) return;
                        const to = element.getBoundingClientRect();
                        element.removeAttribute("data-sidebar-placing");
                        if (!duration || panelPointer || resizeStart || lengthDrag) return;
                        let offset = sidebarDockSlideOffset(next.dock, sameEdge && !next.floating ? next.align : undefined);
                        if (from) {
                                offset = { x: from.x - to.x + (from.width - to.width) / 2,
                                        y: from.y - to.y + (from.height - to.height) / 2 };
                                if (Math.hypot(offset.x, offset.y) < 1) return;
                        }
                        sidebarMove = element.animate([
                                { translate: `${offset.x}px ${offset.y}px`, scale: "1" },
                                { translate: "0px 0px", scale: "1" },
                        ], { duration, easing: WINDOW_EASING });
                });
                return () => {
                        pending = false;
                        element.removeAttribute("data-sidebar-placing");
                };
        });

        function grabFloatingLength(event: PointerEvent) {
                const { length, available, minimum } = floatGeometry;
                if (sidebarMovementLocked || !event.isPrimary || event.button !== 0 || minimum >= available || resizeStart || panelPointer || lengthDrag || !sidebarEl) return;
                sidebarMove?.cancel();
                sidebarEl.setPointerCapture(event.pointerId);
                lengthDrag = { pointer: event.pointerId, coord: horizontalDock ? event.clientX : event.clientY,
                        axis: sidebarAxis, start: { length, available, minimum, percent: floatingPercent, offset: floatingPosition.offset }, percent: floatingPercent };
        }

        function floatingLengthAt(drag: NonNullable<typeof lengthDrag>, event: PointerEvent) {
                const delta = (drag.axis === "horizontal" ? event.clientX : event.clientY) - drag.coord;
                return floatingSidebarResizePercent(drag.start, delta);
        }

        function resizeFloatingLength(event: PointerEvent) {
                if (!sidebarMovementLocked && lengthDrag?.pointer === event.pointerId) lengthDrag.percent = floatingLengthAt(lengthDrag, event);
        }

        function dropFloatingLength(event: PointerEvent) {
                if (lengthDrag?.pointer !== event.pointerId) return;
                if (event.type === "pointerup" && !sidebarMovementLocked) setFloatingSidebarLength(lengthDrag.axis, floatingLengthAt(lengthDrag, event));
                lengthDrag = null;
        }

        function moveSidebarPointer(event: PointerEvent) {
                if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
                        if (panelPointer?.id === event.pointerId) cancelPanelDrag();
                        if (lengthDrag?.pointer === event.pointerId) lengthDrag = null;
                        return;
                }
                dragPanel(event);
                resizeFloatingLength(event);
        }

        function finishSidebarPointer(event: PointerEvent) {
                dropPanel(event);
                dropFloatingLength(event);
        }

        function resizeFloatingWithKeys(event: KeyboardEvent) {
                if (sidebarMovementLocked) return;
                const grow = horizontalDock ? "ArrowRight" : "ArrowDown";
                const shrink = horizontalDock ? "ArrowLeft" : "ArrowUp";
                if (event.key !== grow && event.key !== shrink && event.key !== "Home" && event.key !== "End") return;
                event.preventDefault();
                const direction = floatingPosition.offset > 0.5 ? -1 : 1;
                const percent = event.key === "Home" ? 30 : event.key === "End" ? 100 : floatingPercent + (event.key === grow ? 5 : -5) * direction;
                setFloatingSidebarLength(sidebarAxis, percent);
        }

        function previewPlacement(target: SidebarDropTarget | null, event: PointerEvent): FloatPosition | null {
                if (!panelPointer) return null;
                if (target === "float") return floatingPositionFromDock(sidebarLayout.dock, sidebarLayout.align);
                if (target === "top" || target === "bottom") {
                        const rect = appEl?.getBoundingClientRect();
                        const { available, length } = floatingSidebarGeometry("horizontal", workspaceAppearance.size, appWidth, workspaceAppearance.horizontalLength);
                        const delta = rect ? event.clientX - rect.left - rect.width / 2 : 0;
                        return { edge: target, offset: floatingSidebarDragOffset(0.5, delta, available, length) };
                }
                if (target) {
                        const cell = placementOf(target);
                        return floatingPositionFromDock(cell.dock, cell.align);
                }
                if (!panelPointer.floating) return null;
                const { edge, offset, x, y } = panelPointer;
                const horizontal = isHorizontalDock(edge);
                const { available, length } = floatingSidebarGeometry(horizontal ? "horizontal" : "vertical", workspaceAppearance.size,
                        horizontal ? appWidth : appHeight, horizontal ? workspaceAppearance.horizontalLength : workspaceAppearance.verticalLength);
                return { edge, offset: floatingSidebarDragOffset(offset, horizontal ? event.clientX - x : event.clientY - y, available, length) };
        }

        function startPanelDrag(event: PointerEvent) {
                if (sidebarMovementLocked || !event.isPrimary || event.button !== 0 || panelPointer || resizeStart || lengthDrag || !sidebarEl) return;
                sidebarMove?.cancel();
                panelPointer = { id: event.pointerId, x: event.clientX, y: event.clientY,
                        edge: dock, offset: floatingPosition.offset, floating: workspaceAppearance.floating, active: false };
        }

        function dragPanel(event: PointerEvent) {
                if (event.pointerId !== panelPointer?.id || !appEl || !sidebarEl) return;
                if (sidebarMovementLocked || panelPointer.floating !== workspaceAppearance.floating) {
                        cancelPanelDrag();
                        return;
                }
                const dx = event.clientX - panelPointer.x;
                const dy = event.clientY - panelPointer.y;
                if (!panelPointer.active) {
                        if (Math.hypot(dx, dy) < sidebarDragThreshold) return;
                        panelPointer.active = true;
                }
                if (event.type === "pointermove" && event.buttons !== 0 && !sidebarEl.hasPointerCapture(event.pointerId)) {
                        sidebarEl.setPointerCapture(event.pointerId);
                }
                dropTarget = targetAt(event);
                preview = previewPlacement(dropTarget, event);
                panelDragOffset = dropTarget ? { x: 0, y: 0 } : { x: dx, y: dy };
        }

        function dropPanel(event: PointerEvent) {
                if (event.pointerId !== panelPointer?.id) return;
                const { floating, active } = panelPointer;
                if (event.type !== "pointerup" || !active) { cancelPanelDrag(); return; }
                dragPanel(event);
                if (!panelPointer) return;
                const target = dropTarget;
                const destination = preview;
                cancelPanelDrag();
                if (target === "float") setSidebarFloating(!floating);
                else if (floating && destination) updateWorkspaceAppearance(destination);
                else if (target && target !== "top" && target !== "bottom") {
                        const placement = placementOf(target);
                        setSidebarPlacement(placement.dock, placement.align);
                }
        }

        function cancelPanelDrag() {
                const id = panelPointer?.id;
                panelPointer = null;
                dropTarget = null;
                preview = null;
                panelDragOffset = null;
                if (id !== undefined && sidebarEl?.hasPointerCapture(id)) sidebarEl.releasePointerCapture(id);
        }

        function cancelPanelByKey(event: KeyboardEvent) {
                if (event.key !== "Escape" || !panelPointer) return;
                event.preventDefault();
                cancelPanelDrag();
        }

        const edgeKeys: Record<string, SidebarDock | undefined> = {
                ArrowLeft: "left", ArrowRight: "right", ArrowUp: "top", ArrowDown: "bottom",
        };

        function movePanelByKey(event: KeyboardEvent) {
                if (sidebarMovementLocked || panelPointer || resizeStart || lengthDrag || !event.altKey) return;
                const edge = edgeKeys[event.key];
                if (!edge) return;
                event.preventDefault();
                if (!workspaceAppearance.floating) {
                        setSidebarPlacement(edge, sidebarLayout.align);
                        return;
                }
                const parallel = isHorizontalDock(edge) !== isHorizontalDock(dock);
                if (parallel && !event.shiftKey) {
                        const delta = edge === "left" || edge === "top" ? -0.1 : 0.1;
                        updateWorkspaceAppearance({ offset: Math.min(1, Math.max(0, workspaceAppearance.offset + delta)) });
                } else {
                        updateWorkspaceAppearance({ edge, offset: 0.5 });
                }
        }
        function targetAt(event: PointerEvent) {
                const rect = appEl?.getBoundingClientRect();
                if (!rect) return null;
                const x = event.clientX - rect.left;
                const y = event.clientY - rect.top;
                return dropMarkers.find((marker) => x >= marker.x && x <= marker.x + marker.width &&
                        y >= marker.y && y <= marker.y + marker.height)?.target ?? null;
        }

        function startSidebarResize(event: PointerEvent) {
                if (!event.isPrimary || event.button !== 0 || resizeStart || panelPointer || lengthDrag) return;
                sidebarMove?.cancel();
                const handle = event.currentTarget as HTMLElement;
                handle.focus({ preventScroll: true });
                handle.setPointerCapture(event.pointerId);
                resizeStart = { pointerId: event.pointerId, coordinate: horizontalDock ? event.clientY : event.clientX, size: geometry.size };
        }

        function moveSidebarResize(event: PointerEvent) {
                if (event.pointerId !== resizeStart?.pointerId) return;
                const coordinate = horizontalDock ? event.clientY : event.clientX;
                const size = resizeStart.size + resizeDirection * (coordinate - resizeStart.coordinate);
                if (floating) draggedWidth = floatingWidth(size);
                else sidebarSize[sidebarAxis] = limitSidebarSize(sidebarAxis, size, narrowWindow);
        }

        function floatingWidth(size: number) {
                return Math.max(sidebarSizes.vertical.compact, limitSidebarSize("vertical", size / baseFloat.scale, true));
        }

        function endSidebarResize(event: PointerEvent) {
                if (event.pointerId !== resizeStart?.pointerId) return;
                if (draggedWidth !== null && event.type === "pointerup" && floating && !sidebarMovementLocked)
                        updateWorkspaceAppearance({ verticalWidth: draggedWidth });
                draggedWidth = null;
                resizeStart = null;
        }

        function resizeSidebarWithKeys(event: KeyboardEvent) {
                const limits = sidebarSizes[sidebarAxis];
                const grow = horizontalDock ? "ArrowDown" : "ArrowRight";
                const shrink = horizontalDock ? "ArrowUp" : "ArrowLeft";
                let size: number;
                if (event.key === "Home") size = floating ? 0 : limits.min;
                else if (event.key === "End") size = narrowWindow && !floating ? limits.compactMax : limits.max;
                else if (event.key === grow || event.key === shrink)
                        size = (floating || narrowWindow ? geometry.size : sidebarSize[sidebarAxis]) + (event.key === grow ? 1 : -1) * resizeDirection * 8;
                else return;
                event.preventDefault();
                if (floating) updateWorkspaceAppearance({ verticalWidth: floatingWidth(size) });
                else sidebarSize[sidebarAxis] = limitSidebarSize(sidebarAxis, size, narrowWindow);
        }

        function onTutorialClose() {
                launcherStore.settings.show_tutorial = false;
                saveSettings();
        }

        function selectPendingModpack() {
                if (!pendingModpackName) return;
                const instance = launcherStore.loadedInstances.find(
                        (instance) => instance.name === pendingModpackName,
                );
                if (instance) {
                        pendingModpackName = null;
                        if (instanceNav.editActionGuard || editingInstance || dropOpen) return;
                        selectedInstance = instance;
                        showProfileView = false;
                }
        }

        $effect(() => {
                selectPendingModpack();
        });

        $effect(() => {
                const instances = launcherStore.loadedInstances;
                const sel = selectedInstance;
                if (sel) {
                        const updated = instances.find((i) => i.uuid === sel.uuid);
                        if (
                                updated &&
                                (updated.status !== sel.status ||
                                        updated.name !== sel.name ||
                                        updated.loader !== sel.loader ||
                                        updated.version !== sel.version ||
                                        updated.last_played !== sel.last_played ||
                                        updated.playtime_seconds !== sel.playtime_seconds ||
                                        updated.icon !== sel.icon ||
                                        updated.cover_image !== sel.cover_image)
                        ) {
                                selectedInstance = updated;
                        } else if (!updated) {
                                selectedInstance = null;
                        }
                }
        });

        $effect(() => {
                const instances = launcherStore.loadedInstances;
                const ei = editingInstance;
                if (ei) {
                        const updated = instances.find((i) => i.uuid === ei.uuid);
                        if (updated && updated.overrides !== ei.overrides) {
                                editingInstance = updated;
                        } else if (!updated) {
                                editingInstance = null;
                        }
                }
        });

        function preventNativeContextMenu(event: MouseEvent) {
                if (!event.defaultPrevented) event.preventDefault();
        }

        function usePointerFocus() {
                document.documentElement.setAttribute("data-pointer-focus", "");
        }

        function useKeyboardFocus(event: KeyboardEvent) {
                if (event.key === "Tab") {
                        document.documentElement.removeAttribute("data-pointer-focus");
                }
        }
</script>
<svelte:window
        oncontextmenu={preventNativeContextMenu}
        onpointerdowncapture={usePointerFocus}
        onkeydowncapture={useKeyboardFocus}
        onpointermove={moveSidebarPointer}
        onpointerup={finishSidebarPointer}
        onpointercancel={finishSidebarPointer}
        onkeydown={cancelPanelByKey}
        onblur={() => { cancelPanelDrag(); lengthDrag = null; }}
/>

{#if logParams}
        {#if LogWindow}
                <LogWindow
                        instanceId={logParams.instanceId}
                        instanceName={logParams.instanceName}
                />
        {:else if logError}
                <p role="alert">{t("errors.title")}: {logError}</p>
        {:else}
                <p role="status">{t("common.loading")}</p>
        {/if}
{:else}
        <div
                class="app-container dock-{dock}"
                class:floating-navigation={floating}
                class:drag-over={isDragOver}
                class:moving-panel={panelDragOffset !== null}
                bind:this={appEl}
                bind:clientWidth={appWidth}
                bind:clientHeight={appHeight}
                data-part="app"
                data-sidebar-dock={dock}
        >
                {#if isDragOver}
                        <div class="drag-overlay" use:portalDrop role="status">
                                <div class="drag-overlay-content">
                                        <div class="drag-icon">
                                                <Icon name="instance:box" size={48} />
                                        </div>
                                        <h2>{t(dragPack ? "mrpackExport.drop" : "main.dropTitle")}</h2>
                                        <p>{dragPack?.split(/[\\/]/).pop() ?? t("main.dropDesc")}</p>
                                </div>
                        </div>
                {/if}

                <div class="background-overlay" data-part="background-overlay" aria-hidden="true"></div>
                <div
                        id="instance-sidebar"
                        class="sidebar-container"
                        data-part="sidebar"
                        bind:this={sidebarEl}
                        class:resizing={resizeStart !== null}
                        class:grabbed={panelDragOffset !== null}
                        class:can-grab={!sidebarMovementLocked}
                        class:horizontal={horizontalDock}
                        class:floating-sidebar={floating}
                        style:--float-offset={panelDragOffset && !dropTarget ? workspaceAppearance.offset : floatingPosition.offset}
                        style:--float-margin={`${floatingPanelMargin}px`}
                        style:--float-length={`${floatGeometry.length}px`}
                        style:--float-body-length={`${Math.max(0, floatGeometry.length - 2) / floatGeometry.scale}px`}
                        style:--float-body-thickness={`${(floatGeometry.size - 2) / floatGeometry.scale}px`}
                        style:--float-zoom={floatGeometry.scale}
                        style:--sidebar-size={`${geometry.size}px`}
                        style:--sidebar-card-scale={floating ? 1 : geometry.scale}
                        style:--sidebar-resize-duration={`${sidebarTransitionDuration}s`}
                        class:snapped={!!dropTarget}
                        style:--panel-drag-x={`${panelDragOffset?.x ?? 0}px`}
                        style:--panel-drag-y={`${panelDragOffset?.y ?? 0}px`}
                        onlostpointercapture={(event) => {
                                // Capture can move off the shell while the button is still down.
                                // The window continues the drag and the next move reacquires it.
                                if (event.target === sidebarEl && event.pointerId === panelPointer?.id && event.buttons === 0) cancelPanelDrag();
                                if (event.target === sidebarEl && event.pointerId === lengthDrag?.pointer) lengthDrag = null;
                        }}
                >
                        {#snippet sidebarLock()}
                                {#if workspaceAppearance.showSidebarLock}
                                        <button type="button" class="sidebar-lock" disabled={panelLayout.locked}
                                                aria-pressed={sidebarMovementLocked} aria-label={sidebarLockLabel}
                                                title={panelLayout.locked ? t("settings.launcher.appearance.lockPanels") : sidebarMovementLocked ? t("workspace.unlockSidebarPosition") : sidebarLockLabel}
                                                onclick={() => setSidebarPositionLocked(!isSidebarPositionLocked())}>
                                                <span class="sidebar-lock-badge">
                                                        <Icon name={sidebarMovementLocked ? "ui:lock" : "ui:unlock"} size={11} />
                                                </span>
                                        </button>
                                {/if}
                        {/snippet}
                        {#if !geometry.compact}
                                <Sidebar
                                        bind:selectedInstance
                                        onopenquickmenu={() => (quickMenuOpen = true)}
                                        onopenprofileview={() => (showProfileView = !showProfileView)}
                                        profileOpen={showProfileView}
                                        settingsOpen={quickMenuOpen}
                                        createOpen={openCreateModal}
                                        onopencreateinstance={() => (openCreateModal = true)}
                                        onopeneditinstance={editInstance}
                                        ondeleteinstance={requestDelete}
                                        onopenlibrary={showLibrary}
                                        oninstancemenu={(event) => void instanceMenu?.openContextMenu(event)}
                                        onselectinstance={() => (showProfileView = false)}
                                        {dock}
                                        align={navAlign}
                                        {sidebarLock}
                                        onpaneldrag={sidebarMovementLocked ? undefined : startPanelDrag}
                                        onpanelmovekey={sidebarMovementLocked ? undefined : movePanelByKey}
                                />
                        {:else}
                                <SidebarCompact
                                        bind:selectedInstance
                                        onopenquickmenu={() => (quickMenuOpen = true)}
                                        onopenprofileview={() => (showProfileView = !showProfileView)}
                                        profileOpen={showProfileView}
                                        settingsOpen={quickMenuOpen}
                                        createOpen={openCreateModal}
                                        onopencreateinstance={() => (openCreateModal = true)}
                                        onopenlibrary={showLibrary}
                                        oninstancemenu={(event) => void instanceMenu?.openContextMenu(event)}
                                        onselectinstance={() => (showProfileView = false)}
                                        {dock}
                                        align={navAlign}
                                        {sidebarLock}
                                        floatingScale={floating ? floatGeometry.scale : undefined}
                                        onpaneldrag={sidebarMovementLocked ? undefined : startPanelDrag}
                                        onpanelmovekey={sidebarMovementLocked ? undefined : movePanelByKey}
                                />
                        {/if}
                        {#if floating}
                                {#if !sidebarMovementLocked}
                                        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Keyboard-adjustable panel splitter) -->
                                        <div class="float-length-handle" class:from-start={floatingPosition.offset > 0.5}
                                                role="separator" tabindex="0" aria-orientation={horizontalDock ? "vertical" : "horizontal"}
                                                aria-label={t(horizontalDock ? "workspace.panelWidth" : "workspace.panelHeight")}
                                                aria-valuemin={30} aria-valuemax={100} aria-valuenow={floatingPercent} aria-valuetext={`${floatingPercent}%`}
                                                onpointerdown={grabFloatingLength} onkeydown={resizeFloatingWithKeys}></div>
                                {/if}
                        {/if}
                        {#if !floating || (!horizontalDock && !sidebarMovementLocked)}
                        
                        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Focusable ARIA window splitter) -->
                        <div class="sidebar-resize-handle {dock}"
                                role="separator" tabindex="0"
                                aria-label={t("sidebar.resize")}
                                aria-orientation={horizontalDock ? "horizontal" : "vertical"}
                                aria-valuemin={floating ? baseFloat.size : sidebarSizes[sidebarAxis].min}
                                aria-valuemax={floating ? Math.round(sidebarSizes.vertical.compactMax * baseFloat.scale) : sidebarSizes[sidebarAxis][narrowWindow ? "compactMax" : "max"]}
                                aria-valuenow={geometry.size}
                                onpointerdown={startSidebarResize}
                                onpointermove={moveSidebarResize}
                                onpointerup={endSidebarResize}
                                onpointercancel={endSidebarResize}
                                onlostpointercapture={endSidebarResize}
                                onkeydown={resizeSidebarWithKeys}
                        ></div>
                        {/if}
                </div>

                {#each dropMarkers as marker (marker.target)}
                        <div
                                class="dock-preview {marker.edge}"
                                class:active={dropTarget === marker.target}
                                style:left={`${marker.x}px`}
                                style:top={`${marker.y}px`}
                                style:width={`${marker.width}px`}
                                style:height={`${marker.height}px`}
                                aria-hidden="true"
                        >
                                {#if marker.target === "float"}
                                        <Icon name={workspaceAppearance.floating ? "ui:pin" : "ui:unlock"} size={16} />
                                        {t(workspaceAppearance.floating ? "workspace.dockSidebar" : "workspace.detachSidebar")}
                                {:else}
                                        <span class="dock-bar"></span>
                                {/if}
                        </div>
                {/each}

                <main class="main-content" data-part="content"
                        style:--dock-space={floating || panelDragOffset !== null ? "0px" : `${geometry.size}px`}
                        style:transition-duration={resizeStart ? "0s" : `${sidebarTransitionDuration}s`}>


                        <div class="instance-surface">
                        {#if selectedInstance}
                                <div class="view-pane" in:windowSlide={{ edge: "right", distance: 24, fade: true }} out:windowSlide={{ edge: "left", distance: 24, fade: true }}>
                                        <InstanceView {selectedInstance} onopenlibrary={showLibrary} />
                                </div>
                        {:else if !startupReady || launcherStore.instancesLoading}
                                <div class="view-pane" in:windowSlide={{ edge: "right", distance: 24, fade: true }} out:windowSlide={{ edge: "left", distance: 24, fade: true }}>
                                        <InstanceViewSkeleton />
                                </div>
                        {:else}
                                <div class="view-pane" in:windowSlide={{ edge: "left", distance: 24, fade: true }} out:windowSlide={{ edge: "right", distance: 24, fade: true }}>
                                        <InstanceLibrary
                                                onselect={openInstance}
                                                oncreate={() => (openCreateModal = true)}
                                                oninstancemenu={(event, anchor) => void instanceMenu?.openContextMenu(event, anchor)}
                                        />
                                </div>
                        {/if}
                        </div>
                </main>
        </div>

        {#if ProfileView}
                <ProfileView open={showProfileView} onclose={() => (showProfileView = false)} />
        {/if}

        <OfflineWarning />
        <SidebarContextMenu bind:this={instanceMenu} onedit={editInstance} ondelete={requestDelete} onpin={setMenuPin} />
        <DeleteInstanceModal bind:open={deleteOpen} instanceName={deleteTarget?.name ?? ""} onconfirm={confirmDelete} />

        <Drawer bind:open={quickMenuOpen} direction={horizontalDock ? (navAlign === "start" ? "left" : "right") : dock}>
                {#if SettingsComponent}
                        <SettingsComponent onclose={() => (quickMenuOpen = false)} />
                {:else}
                        <SettingsSkeleton />
                {/if}
        </Drawer>

        {#if editingInstance}
                <Drawer bind:open={instanceEditorOpen} direction="right" onclosed={() => (editingInstance = null)}>
                        {#if InstanceDrawer}
                                <InstanceDrawer
                                        onclose={() => (instanceEditorOpen = false)}
                                        instance={editingInstance}
                                />
                        {:else}
                                <InstanceDrawerSkeleton />
                        {/if}
                </Drawer>
        {/if}



        {#if dropOpen}
                <ModalBase bind:open={dropOpen} title={t("mrpackExport.importTitle")} width="680px" focusOnOpen scrollBody closeDisabled={dropBusy}>
                        {#key dropPath}
                                <InstanceImportStep initialPath={dropPath} bind:loading={dropBusy} onImported={() => (dropOpen = false)} />
                        {/key}
                </ModalBase>
        {/if}

        {#if CreateInstanceModal}
                <CreateInstanceModal
                        bind:this={createDialog}
                        bind:open={openCreateModal}
                        oninstallstarted={(name) => (pendingModpackName = name)}
                        oninstallfailed={(name) => {
                                if (pendingModpackName === name) pendingModpackName = null;
                        }}
                />
        {/if}

        {#if Tutorial}
                <Tutorial
                        bind:open={showTutorial}
                        onclose={onTutorialClose}
                        onopensettings={() => (quickMenuOpen = true)}
                />
        {/if}

        <NotificationContainer />
        <JreInstallPrompt />
        {#if launcherStore.reauthPrompt && !logParams}
                <AccountSetup
                        provider={getAccountProvider(launcherStore.reauthPrompt)}
                        initialServerUrl={launcherStore.reauthPrompt.yggdrasil_server_url ??
                                undefined}
                        autoConnect={launcherStore.reauthPrompt.user_type === "Yggdrasil"}
                        reauthUsername={launcherStore.reauthPrompt.username}
                        onclose={() => (launcherStore.reauthPrompt = null)}
                />
        {/if}
        {#if UpdateModal}
                <UpdateModal />
        {/if}
{/if}

<style>
        /* Панель экрана занимает всю поверхность, поэтому при переходе
           входящий и уходящий экраны перекрываются и не сдвигают друг друга. */
        .instance-surface > .view-pane {
        	position: absolute;
        	inset: 0;
        	display: flex;
        	flex-direction: column;
        	min-width: 0;
        	min-height: 0;
        }

        .instance-surface {
                position: relative;
                display: flex;
                flex: 1;
                min-height: 0;
                min-width: 0;
        }

        .main-content {
                position: absolute;
                inset: 0;
                overflow: clip;
                transition-property: left, right, top, bottom;
                transition-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
        }
        .dock-left .main-content { left: var(--dock-space); }
        .dock-right .main-content { right: var(--dock-space); }
        .dock-top .main-content { top: var(--dock-space); }
        .dock-bottom .main-content { bottom: var(--dock-space); }

        .drag-overlay {
                position: fixed;
                inset: 0;
                z-index: 2147483647;
                pointer-events: none;
                background: var(--bg-overlay);
                display: flex;
                align-items: center;
                justify-content: center;
                backdrop-filter: blur(var(--backdrop-blur-overlay, 4px));
        }

        .drag-overlay-content {
                text-align: center;
                color: var(--text-primary);
                padding: 32px;
                max-width: min(460px, 80vw);
                overflow-wrap: anywhere;
                background: var(--bg-sidebar);
                border: 2px dashed var(--accent);
                border-radius: var(--border-radius-lg);
                box-shadow: var(--shadow-lg);
        }

        .drag-overlay-content .drag-icon {
                color: var(--accent);
                display: flex;
                justify-content: center;
                align-items: center;
                margin-bottom: 16px;
        }

        .drag-overlay-content h2 {
                font-size: 1.5rem;
                margin-bottom: 8px;
        }

        .drag-overlay-content p {
                font-size: 0.9rem;
                opacity: 0.8;
        }

        .sidebar-container {
                --sidebar-edge-inset: 5px;
                position: relative;
                flex-shrink: 0;
                overflow: visible;
                display: flex;
                width: var(--sidebar-size);
                background: var(--bg-sidebar);
                transition: width var(--sidebar-resize-duration) cubic-bezier(0.32, 0.72, 0, 1);
        }

        .sidebar-container:not(.horizontal) { --instance-icon-inset: 6px; }

        .can-grab :global(.sidebar-header), .can-grab :global(.section-head) {
                touch-action: none;
        }
        .sidebar-container.grabbed,
        .floating-navigation .sidebar-container.grabbed {
                z-index: 80;
                outline: 1px solid var(--accent);
                outline-offset: -1px;
                box-shadow: 0 8px 26px #0005;
        }
        .sidebar-container.grabbed {
                translate: var(--panel-drag-x) var(--panel-drag-y);
                transition: none;
                transform-origin: center;
                border-radius: 18px;
        }
        @media (prefers-reduced-motion: no-preference) {
                :global(html:not([data-reduce-motion])) .sidebar-container.grabbed {
                        scale: .96;
                        transition: scale 160ms ease-out, translate 55ms ease-out;
                }
                :global(html:not([data-reduce-motion])) .sidebar-container.grabbed.snapped {
                        scale: 1;
                        transition: none;
                }
        }
        /* Keep the same edge as the drag origin, but give its flex space back to the content. */
        .sidebar-container.grabbed:not(.floating-sidebar) { position: absolute; }
        .dock-left .grabbed:not(.floating-sidebar) { inset: 0 auto 0 0; }
        .dock-right .grabbed:not(.floating-sidebar) { inset: 0 0 0 auto; }
        .dock-top .grabbed:not(.floating-sidebar) { inset: 0 0 auto; }
        .dock-bottom .grabbed:not(.floating-sidebar) { inset: auto 0 0; }

        .sidebar-container.resizing { transition: none; }

        .sidebar-resize-handle {
                position: absolute;
                z-index: 51;
                touch-action: none;
        }
        .sidebar-resize-handle.left, .sidebar-resize-handle.right {
                inset-block: 0;
                width: 10px;
                cursor: ew-resize;
        }
        .sidebar-resize-handle.left { right: -5px; }
        .sidebar-resize-handle.right { left: -5px; }
        .sidebar-resize-handle.top, .sidebar-resize-handle.bottom {
                inset-inline: 0;
                height: 10px;
                cursor: ns-resize;
        }
        .sidebar-resize-handle.top { bottom: -5px; }
        .sidebar-resize-handle.bottom { top: -5px; }
        .sidebar-resize-handle::after {
                content: "";
                position: absolute;
                border-radius: 4px;
                background: var(--text-muted);
        }
        .sidebar-resize-handle.left::after, .sidebar-resize-handle.right::after {
                inset: calc(50% - 18px) 4px;
        }
        .sidebar-resize-handle.top::after, .sidebar-resize-handle.bottom::after {
                inset: 4px calc(50% - 18px);
        }
        .sidebar-resize-handle:is(:hover, :focus-visible)::after,
        .resizing .sidebar-resize-handle::after {
                background: var(--accent);
        }

        /* ---- Barra acoplada a otro borde ---- */
        .app-container.dock-right {
                flex-direction: row-reverse;
        }

        .app-container.dock-top {
                flex-direction: column;
        }

        .app-container.dock-bottom {
                flex-direction: column-reverse;
        }

        .app-container.dock-top .main-content,
        .app-container.dock-bottom .main-content {
                min-height: 0;
        }

        .sidebar-container.horizontal {
                width: 100%;
                height: var(--sidebar-size);
                transition-property: height;
                z-index: 50;
        }
        .sidebar-container:global([data-sidebar-placing]) { transition: none; }

        .app-container { position: relative; overflow: clip; }
        .background-overlay { pointer-events: none; }
        .app-container.moving-panel { overflow: clip; }
        .floating-navigation .floating-sidebar {
                position: absolute;
                z-index: 51;
                box-sizing: border-box;
                width: var(--sidebar-size);
                height: var(--float-length);
                border: 1px solid var(--border);
                border-radius: var(--launcher-radius);
                background: var(--bg-sidebar);
                box-shadow: 0 6px 20px #0003;
        }
        .floating-navigation .floating-sidebar.horizontal {
                width: var(--float-length);
                height: var(--sidebar-size);
        }
        .floating-sidebar :global(.sidebar-compact) {
                --sidebar-size: var(--float-body-thickness);
                width: var(--float-body-thickness);
                height: var(--float-body-length);
                zoom: var(--float-zoom);
                border: 0;
                border-radius: inherit;
        }
        .floating-sidebar.horizontal :global(.sidebar-compact) {
                width: var(--float-body-length);
                height: var(--float-body-thickness);
        }
        .dock-left .floating-sidebar, .dock-right .floating-sidebar {
                top: calc(var(--float-margin) + (100% - var(--float-length) - 2 * var(--float-margin)) * var(--float-offset));
        }
        .dock-top .floating-sidebar, .dock-bottom .floating-sidebar {
                left: calc(var(--float-margin) + (100% - var(--float-length) - 2 * var(--float-margin)) * var(--float-offset));
        }
        .dock-left .floating-sidebar { left: 10px; }
        .dock-right .floating-sidebar { right: 10px; }
        .dock-top .floating-sidebar { top: 10px; }
        .dock-bottom .floating-sidebar { bottom: 10px; }
        .floating-sidebar .sidebar-resize-handle::after {
                height: 26px;
                width: 4px;
                background: var(--text-muted);
                opacity: 1;
        }
        .float-length-handle {
                position: absolute;
                z-index: 20;
                left: 50%;
                bottom: 0;
                transform: translate(-50%, 50%);
                display: grid;
                place-items: center;
                width: 38px;
                height: 18px;
                cursor: ns-resize;
                touch-action: none;
        }
        .float-length-handle.from-start { bottom: auto; top: 0; transform: translate(-50%, -50%); }
        .horizontal .float-length-handle {
                left: auto;
                right: 0;
                top: 50%;
                bottom: auto;
                transform: translate(50%, -50%);
                width: 18px;
                height: 38px;
                cursor: ew-resize;
        }
        .horizontal .float-length-handle.from-start { right: auto; left: 0; transform: translate(-50%, -50%); }
        .float-length-handle::after { content: ""; width: 26px; height: 4px; background: var(--text-muted); border-radius: 3px; }
        .horizontal .float-length-handle::after { width: 4px; height: 26px; }
        .float-length-handle:is(:hover, :focus-visible)::after { background: var(--accent); }

        /* The hit area is larger than the badge, but leaves the Library icon clickable. */
        .sidebar-lock {
                position: absolute;
                z-index: 1;
                top: var(--sidebar-lock-top, -9px);
                right: -4px;
                display: grid;
                place-items: center;
                width: 28px;
                height: 28px;
                padding: 0;
                border: 0;
                border-radius: 50%;
                background: transparent;
                color: var(--text-secondary);
                cursor: pointer;
        }
        .sidebar-lock-badge {
                display: grid;
                place-items: center;
                width: 17px;
                height: 17px;
                border: 1px solid var(--border);
                border-radius: 50%;
                background: var(--bg-card);
                box-shadow: 0 0 0 1px var(--bg-sidebar);
                transform: translate(4px, -2px);
        }
        .sidebar-lock[aria-pressed="true"] .sidebar-lock-badge {
                color: var(--accent);
                border-color: currentColor;
        }
        .sidebar-lock:not(:disabled):is(:hover, :focus-visible) .sidebar-lock-badge {
                color: var(--text-primary);
                border-color: var(--launcher-hover-border);
        }
        .sidebar-lock:disabled { cursor: default; pointer-events: none; }

        /* A shared edge marker for both sidebar modes. It does not intercept the drag. */
        .dock-preview {
                position: absolute;
                z-index: 900;
                box-sizing: border-box;
                pointer-events: none;
                border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border-color));
                border-radius: var(--launcher-control-radius);
                background: color-mix(in srgb, var(--accent) 9%, var(--bg-card));
                opacity: 0.65;
                animation: dock-preview-in 0.14s ease-out;
                transition: opacity 0.15s, border-color 0.15s, background 0.15s, box-shadow 0.15s;
        }

        .dock-preview .dock-bar {
                position: absolute;
                inset: 6px 6px auto;
                height: 4px;
                border-radius: 2px;
                background: var(--text-muted);
                transition: background 0.15s;
        }

        .dock-preview.left .dock-bar { inset: 6px auto 6px 6px; height: auto; width: 4px; }
        .dock-preview.right .dock-bar { inset: 6px 6px 6px auto; height: auto; width: 4px; }
        .dock-preview.bottom .dock-bar { top: auto; bottom: 6px; }

        .dock-preview:not(.center).active {
                background: transparent;
                box-shadow: none;
        }
        .dock-preview.active {
                opacity: 1;
                border-color: var(--accent);
                background: color-mix(in srgb, var(--accent) 14%, var(--bg-card));
                box-shadow: 0 0 14px color-mix(in srgb, var(--accent) 35%, transparent);
        }

        .dock-preview.active .dock-bar {
                background: var(--accent);
        }

        .dock-preview.center {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 6px;
                padding: 4px 8px;
                color: var(--text-primary);
                font-size: .85rem;
                text-align: center;
        }

        @keyframes dock-preview-in {
                from { opacity: 0; }
        }

        @media (prefers-reduced-motion: reduce) {
                .dock-preview, .dock-preview .dock-bar { animation: none; transition: none; }
        }

        :global(html.panel-dragging),
        :global(html.panel-dragging *) {
                cursor: default !important;
                user-select: none !important;
        }

        .empty-state {
                position: relative;
                gap: var(--space-md);
        }

        .empty-logo {
                width: 68px;
                height: 68px;
                background: var(--cubic-logo);
                background-size: contain;
                background-repeat: no-repeat;
                background-position: center;
        }
</style>
