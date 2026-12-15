(() => {
    const KEY = "theme";
    const root = document.documentElement;

    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch (error) { /* storage is unavailable */ }

    const prefersDark = window.matchMedia
        && window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = saved || (prefersDark ? "dark" : "light");

    document.addEventListener("DOMContentLoaded", () => {
        const button = document.getElementById("theme-toggle");
        if (!button) return;

        const sync = () => {
            const dark = root.dataset.theme === "dark";
            button.textContent = dark ? "Light mode" : "Night mode";
            button.setAttribute("aria-pressed", String(dark));
        };

        button.addEventListener("click", () => {
            root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
            try { localStorage.setItem(KEY, root.dataset.theme); } catch (error) { /* ignore */ }
            sync();
        });
        sync();
    });
})();