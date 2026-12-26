export function toolHints(group: HTMLElement) {
    const panel = group.closest<HTMLElement>("[data-dock]")!;
    const compact = panel.classList.contains("sidebar-compact");
    const controller = new AbortController();
    const options = { signal: controller.signal };
    let clear = () => {};

    function show(button: HTMLButtonElement) {
        clear();
        const text = button.getAttribute("aria-label");
        if (!text) return;
        const label = button.querySelector<HTMLElement>(".sidebar-tool-label") ?? document.createElement("span");
        label.setAttribute("aria-hidden", "true");
        const inner = document.createElement("span");
        inner.textContent = text;
        label.replaceChildren(inner);
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        let motion: Animation | undefined;
        let lastOverflow = -1;
        let settle = 0;
        function layout() {
            if (!compact) {

                label.style.setProperty("--label-width", inner.offsetWidth + "px");
                window.clearTimeout(settle);
                settle = window.setTimeout(startScroll, 55);
                return;
            }
            positionTip();
        }
        function startScroll() {
                const overflow = Math.max(0, inner.scrollWidth - label.clientWidth);
                if (overflow === lastOverflow) return;
                lastOverflow = overflow;
                motion?.cancel();
                if (overflow > 1 && !reduced) {
                    const travel = Math.max(950, overflow * 34);
                    const duration = travel * 2 + 600;
                    const end = 'translateX(' + -overflow + 'px)';
                    motion = inner.animate([
                        { transform: 'translateX(0)' },
                        { transform: 'translateX(0)', offset: 180 / duration, easing: "ease-in-out" },
                        { transform: end, offset: (180 + travel) / duration },
                        { transform: end, offset: (600 + travel) / duration, easing: "ease-in-out" },
                        { transform: 'translateX(0)' },
                    ], { duration, iterations: Infinity });
                }
        }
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
        label.className = compact ? "sidebar-tool-tip" : "sidebar-tool-label";
        if (compact) document.body.append(label);
        else {
            if (!label.isConnected) button.append(label);
            label.style.setProperty("--label-width", inner.offsetWidth + "px");
            label.classList.add("is-open");
        }
        const observer = new ResizeObserver(layout);
        observer.observe(label);
        observer.observe(inner);
        observer.observe(panel);
        window.addEventListener("resize", layout);
        layout();
        if (compact && !reduced) label.animate([
            { opacity: 0, transform: "scale(.94)" },
            { opacity: 1, transform: "none" }
        ], { duration: 150, easing: "ease-out" });
        clear = () => {
            observer.disconnect();
            window.removeEventListener("resize", layout);
            motion?.cancel();
            window.clearTimeout(settle);
            if (compact) label.remove();
            else label.classList.remove("is-open");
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
        const expanded = compact ? undefined : buttons.find(b => b.getAttribute("aria-expanded") === "true");
        const current = compact ? undefined : buttons.find(b => b.getAttribute("aria-current") === "page");
        const next = expanded ?? hover ?? current;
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
        observer.observe(button, { attributes: true, attributeFilter: ["aria-label", "aria-expanded", "aria-current"] });
        button.addEventListener("mouseenter", () => { hover = button; refresh(); }, options);
        button.addEventListener("mouseleave", () => {
            if (compact) return dismiss();
            requestAnimationFrame(() => {
                if (!controller.signal.aborted && hover === button && !button.matches(":hover")) dismiss();
            });
        }, options);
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
    return { destroy() { controller.abort(); observer.disconnect(); clear();
        group.querySelectorAll(".sidebar-tool-label").forEach(label => label.remove()); } };
}