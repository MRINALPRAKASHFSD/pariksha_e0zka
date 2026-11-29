/* global window, document */
/* eslint-disable @typescript-eslint/no-unused-vars */
(function () {
  try {
    var raw = window.localStorage.getItem("pariksha.ui.preferences");
    var mode = "light";
    if (raw) {
      var parsed = JSON.parse(raw);
      if (
        parsed &&
        (parsed.themeMode === "light" ||
          parsed.themeMode === "dark" ||
          parsed.themeMode === "system")
      ) {
        mode = parsed.themeMode;
      }
      if (parsed && parsed.density === "compact") {
        document.documentElement.dataset.density = "compact";
      }
      if (parsed && parsed.reducedMotion === true) {
        document.documentElement.dataset.motion = "reduce";
      }
    }
    var prefersDark =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var isDark = mode === "dark" || (mode === "system" && prefersDark);
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
    var themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", isDark ? "hsl(165 10% 7.8%)" : "hsl(45 30.8% 94.9%)");
    }
  } catch (_e) {
    document.documentElement.classList.remove("dark");
    document.documentElement.style.colorScheme = "light";
  }
})();
