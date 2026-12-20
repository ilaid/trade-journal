// Add transparency to a colour that may be a hex literal OR a CSS variable.
// String concatenation (`${c}22`) only works for hex and silently produces an
// invalid value like "var(--accent)22", which the browser drops.
export const alpha = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
