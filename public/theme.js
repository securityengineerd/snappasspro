(function () {
  try {
    var stored = localStorage.getItem("snappass-theme");
    var theme =
      stored === "light" || stored === "dark"
        ? stored
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    document.documentElement.dataset.theme = theme;
  } catch {
    // Ignore storage access failures and keep the default theme.
  }
})();
