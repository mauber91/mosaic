const colors = [
  "#6753e9",
  "#26b6a1",
  "#ff9667",
  "#b6a7ff",
  "#6e9fea",
  "#ee709e",
  "#ddbb53",
  "#8bc58a",
];
const palettes = {
  default: colors,
  ocean: [
    "#1474ce",
    "#00a49a",
    "#6449be",
    "#4eb6e6",
    "#165792",
    "#47a479",
    "#b175cc",
    "#617fae",
  ],
  sunset: [
    "#ed6339",
    "#cb3875",
    "#f0a124",
    "#8d4fbd",
    "#ff8978",
    "#bb5928",
    "#bc7ea9",
    "#e55353",
  ],
  forest: [
    "#138566",
    "#73aa35",
    "#1e768c",
    "#d5a02a",
    "#456646",
    "#51c3a4",
    "#7b8134",
    "#227a42",
  ],
};
const namedColors = {
  red: "#dc3545",
  blue: "#2563eb",
  green: "#15803d",
  orange: "#ea580c",
  yellow: "#eab308",
  purple: "#7c3aed",
  pink: "#db2777",
  teal: "#0d9488",
  black: "#111827",
  white: "#ffffff",
};
const backgroundPresets = {
  default: "#ffffff",
  dark: "#20293d",
  light: "#eff3fc",
};
const hexColor = /^#[0-9a-f]{6}$/i;
const styleProps = {
  background: { presets: Object.keys(backgroundPresets), format: "#RRGGBB" },
  font: ["default", "serif", "mono"],
  radius: "pixels",
  padding: "pixels",
  size: ["default", "small", "large"],
  palette: Object.keys(palettes),
  color: "hex",
};
const properties = {
  bar: styleProps,
  line: styleProps,
  grouped: styleProps,
  donut: styleProps,
  kpi: styleProps,
  note: styleProps,
  table: styleProps,
  vega: styleProps,
};
function validStyle(type, key, value) {
  const rule = properties[type]?.[key];
  if (typeof value !== "string") return false;
  if (rule === "pixels")
    return value === "default" || (/^\d{1,2}$/.test(value) && +value <= 64);
  if (rule && key === "palette" && value.includes(","))
    return (
      value.split(",").length <= 16 &&
      value.split(",").every((c) => hexColor.test(c))
    );
  if (rule && key === "background")
    return Object.hasOwn(backgroundPresets, value) || hexColor.test(value);
  return rule === "hex"
    ? hexColor.test(value)
    : Array.isArray(rule) && rule.includes(value);
}
function setStyle(w: Widget, key: string, value: string): Widget {
  if (typeof value === "string" && (key === "background" || key === "color")) {
    value = value.trim().toLowerCase();
    if (Object.hasOwn(namedColors, value)) value = namedColors[value];
  }
  if ((key === "radius" || key === "padding") && typeof value === "string")
    value = value.replace(/px$/i, "");
  if (key === "palette" && typeof value === "string")
    value = value.replace(/\s*,\s*/g, ",");
  if (!validStyle(w.type, key, value)) {
    const rule = properties[w.type]?.[key];
    if (key === "background")
      throw Error(
        "Use a six-digit hex color, default, dark, or light for the background of " +
          w.title +
          ".",
      );
    if (Array.isArray(rule))
      throw Error(
        "Invalid " +
          key +
          " for " +
          w.title +
          ". Choose " +
          rule.join(", ") +
          ".",
      );
    if (rule === "hex")
      throw Error(
        "Use a named color or a six-digit hex color for " + w.title + ".",
      );
    throw Error("Unsupported style property " + key + " on " + w.title + ".");
  }
  const style = { ...w.style };
  if (key === "palette") delete style.color;
  if (value === "default") delete style[key];
  else style[key] = value;
  return { ...w, style };
}
function backgroundHex(value) {
  if (Object.hasOwn(backgroundPresets, value)) return backgroundPresets[value];
  return hexColor.test(value) ? value.toLowerCase() : backgroundPresets.default;
}
function darkBackground(hex) {
  const channels = hex
    .slice(1)
    .match(/../g)
    .map((channel) => {
      const n = parseInt(channel, 16) / 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    });
  return (
    0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2] < 0.179
  );
}
function chartColors(w: Widget): string[] {
  const base =
    palettes[w.style?.palette || "default"] ?? w.style.palette.split(",");
  return w.style?.color ? [w.style.color, ...base.slice(1)] : base;
}
