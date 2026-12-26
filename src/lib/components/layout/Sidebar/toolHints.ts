export function toolHints(group: HTMLElement) {
    const panel = group.closest<HTMLElement>("[data-dock]")!;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    let clear = () => {};

    function show(button: HTMLButtonElement) {
        clear();
        const text = button.getAttribute("aria-label");
        if (!text) return;
        const label = document.createElement("span");
        label.setAttribute("aria-hidden", "true");
        label.textContent = text;
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        function positionTip() {
            const r = button.getBoundingClientRect();
            const p = panel.getBoundingClientRect();
            const { offsetWidth: w, offsetHeight: h } = label;
            const vw = document.documentElement.clientWidth;
            const vh = document.documentElement.clientHeight;
            let x = r.left + (r.width - w) / 2;
            let y = r.top + (r.height - h) / 2;
            const dock = panel.dataset.dock;
            if (dock === "top" || dock === "bottom") {
                y = dock === "top" ? p.bottom + 8 : p.top - h - 8;
            } else {
                x = dock === "left" ? p.right + 8 : p.left - w - 8;
            }
            label.style.left = Math.max(6, Math.min(x, vw - w - 6)) + "px";
            label.style.top = Math.max(6, Math.min(y, vh - h - 6)) + "px";
        }
        label.className = "sidebar-tool-tip";
        document.body.append(label);
        const observer = new ResizeObserver(positionTip);
        observer.observe(label);
        observer.observe(panel);
        window.addEventListener("resize", positionTip);
        positionTip();
        if (!reduced) label.animate([
            { opacity: 0, transform: "scale(.94)" },
            { opacity: 1, transform: "none" }
        ], { duration: 150, easing: "ease-out" });
        clear = () => {
            observer.disconnect();
            window.removeEventListener("resize", positionTip);
            label.remove();
            clear = () => {};
        };
    }

    const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>(
        ".library-actions button, .sd-header, .rail-settings"
    ));
    let hover: HTMLButtonElement | undefined;
    let visible: HTMLButtonElement | undefined;
    let visibleText: string | null | undefined;
    function refresh() {
        const next = hover;
        const text = next?.getAttribute("aria-label");
        if (next === visible && text === visibleText) return;
        visibleText = text;
        visible = next;
        if (next) show(next);
        else clear();
    }
    function dismiss() {
        hover = undefined;
        refresh();
    }
    const observer = new MutationObserver(refresh);
    for (const button of buttons) {
        observer.observe(button, { attributes: true, attributeFilter: ["aria-label"] });
        button.addEventListener("mouseenter", () => { hover = button; refresh(); }, options);
        button.addEventListener("mouseleave", dismiss, options);
        button.addEventListener("blur", dismiss, options);
        button.addEventListener("click", dismiss, options);
    }
    window.addEventListener("keydown", event => {
        if (event.key === "Escape") dismiss();
        if (event.key === "Tab") requestAnimationFrame(() => {
            if (controller.signal.aborted) return;
            hover = buttons.find(button => button === document.activeElement);
            refresh();
        });
    }, { ...options, capture: true });
    refresh();
    return { destroy() { controller.abort(); observer.disconnect(); clear(); } };
}