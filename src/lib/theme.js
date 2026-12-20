// Theme is applied to <html data-theme>, and the inline script in index.html sets
// it before first paint so a dark-mode user never sees a white flash.
const KEY = "tm-theme";
const prefersDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;

export function currentTheme() {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark" || attr === "light") return attr;
  return prefersDark() ? "dark" : "light";
}

export function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // private browsing — the theme still applies for this visit
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#0b0d14" : "#e7e9f1");
  return theme;
}

export const toggleTheme = () => applyTheme(currentTheme() === "dark" ? "light" : "dark");
