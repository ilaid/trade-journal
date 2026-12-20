import { useState } from "react";
import { currentTheme, toggleTheme } from "../lib/theme";

export default function ThemeToggle() {
  const [theme, setTheme] = useState(currentTheme);
  const dark = theme === "dark";

  return (
    <button
      onClick={() => setTheme(toggleTheme())}
      title={dark ? "עבור למצב בהיר" : "עבור למצב כהה"}
      aria-label={dark ? "עבור למצב בהיר" : "עבור למצב כהה"}
      style={{
        background: "none",
        border: "1px solid var(--border)",
        borderRadius: 7,
        color: "var(--ink-muted)",
        padding: "6px 10px",
        cursor: "pointer",
        fontSize: 12,
        lineHeight: 1,
        fontFamily: "'Inter',system-ui,sans-serif",
      }}
    >
      {dark ? "☀️" : "🌙"}
    </button>
  );
}
