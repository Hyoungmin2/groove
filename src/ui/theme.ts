// Shared design tokens — SDS variables from the Groove Figma file
// ("High-fidelity screens"). Same values ProfileScreen already used inline.

export const C = {
  bg: "#FFFDF8", // background/default/default
  bgSecondary: "#F9F6EF", // background/default/secondary
  bgTertiary: "#DDDAD4", // background/default/tertiary
  neutral: "#1C1B19", // background/neutral/default
  neutralHover: "#55524F", // background/neutral/hover
  brand: "#F0F573", // background/brand/default
  brandTertiary: "#DFE52B", // background/brand/tertiary
  brandBorder: "#DFE52B", // border/brand/secondary
  border: "#DDDAD4", // border/default/default
  text: "#393735", // text/default/default
  textSecondary: "#706D6A",
  textTertiary: "#A6A39F",
  textOnNeutral: "#FFFDF8", // text/neutral/default
  textOnBrand: "#2A2B04", // text/brand/on-brand
  disabled: "#8F8C88",
};

export const F = {
  heading: "AveriaSerifLibre_700Bold",
  subheading: "AveriaSerifLibre_400Regular",
  body: "Archivo_400Regular",
  bodyStrong: "Archivo_600SemiBold",
};

// Height the floating pill nav takes up (66 pill + breathing room), so
// scrolling screens can pad their content above it.
export const BOTTOM_NAV_SPACE = 110;

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const DAY_LABEL: Record<(typeof DAYS)[number], string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

// 'daily' | 'weekdays' | 'weekends' | 'sat,sun' -> ["Sat", "Sun"]
export function dayLabels(days: string | null | undefined): string[] {
  if (!days || days === "daily") return ["Every day"];
  if (days === "weekdays") return ["Mon–Fri"];
  if (days === "weekends") return ["Sat", "Sun"];
  return days
    .split(",")
    .map((d) => DAY_LABEL[d.trim() as (typeof DAYS)[number]])
    .filter(Boolean);
}

// '08:00:00' -> '08:00 am' (Figma format)
export function formatTime(t: string | null | undefined): string {
  if (!t) return "";
  const [hh, mm] = t.split(":");
  const h = Number(hh);
  if (Number.isNaN(h)) return "";
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${mm ?? "00"} ${suffix}`;
}
