<script lang="ts">
    import Icon from "$lib/icons/Icon.svelte";
    import { t } from "$lib/i18n";
    let { compact = false, createOpen = false, horizontal, reversed, onopencreateinstance, onopenlibrary, current }: {
        current: boolean;
        compact?: boolean;
        createOpen?: boolean;
        horizontal: boolean;
        reversed: boolean;
        onopencreateinstance?: () => void;
        onopenlibrary?: () => void;
    } = $props();
</script>

<div class="actions library-actions" class:compact class:horizontal class:reversed>
    <button type="button" data-tutorial="create-instance" aria-expanded={createOpen} onclick={onopencreateinstance}
        title={t("sidebar.createInstance")} aria-label={t("sidebar.createInstance")}>
        <Icon name="nav:create" size={18} />
    </button>
    <button type="button" onclick={onopenlibrary} aria-current={current ? "page" : undefined}
        title={t("library.title")} aria-label={t("library.title")}>
        <Icon name="instance:grid" size={18} />
    </button>
</div>

<style>
    .actions { display: flex; flex: 1; min-width: 0; gap: 5px; }
    .compact { flex: none; flex-direction: column; }
    .horizontal { flex-direction: row; }
    .horizontal.reversed { flex-direction: row-reverse; }
    .compact.reversed:not(.horizontal) { flex-direction: column-reverse; }
    button {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        min-width: 0;
        flex: 1;
        height: 34px;
        cursor: pointer;
        padding: 0;
    }
    .compact button { flex: none; }
</style>
