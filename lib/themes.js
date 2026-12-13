// Mostly light themes, one dark.
// Each: bg, surface, ink, muted, line, primary, primarySoft, accent, chart colors
export const THEMES = {
  coral: {
    label: "Coral & Slate", bg: "#F7F5F2", surface: "#FFFFFF", ink: "#1F2A37", muted: "#6B7280", line: "#E7E2DC",
    primary: "#2F3E52", primarySoft: "#E9EDF2", accent: "#E8735A", good: "#2E8B6F", bad: "#D1495B",
    chart: ["#E8735A", "#2F3E52", "#F2B880", "#7FA7C9", "#B48EAD", "#8FB9A8", "#C9A66B", "#D97B93"],
  },
  ocean: {
    label: "Ocean Mist", bg: "#F3F7FA", surface: "#FFFFFF", ink: "#14283A", muted: "#62748A", line: "#DDE6EE",
    primary: "#1D5C8C", primarySoft: "#E3EEF7", accent: "#36A2C9", good: "#2E8B6F", bad: "#D1495B",
    chart: ["#1D5C8C", "#36A2C9", "#8CC7E0", "#F2B880", "#9C89B8", "#F0A6CA", "#B8BEDD", "#5B7DB1"],
  },
  blush: {
    label: "Blush", bg: "#FBF6F6", surface: "#FFFFFF", ink: "#3A2A30", muted: "#8A7178", line: "#F0E2E4",
    primary: "#9E4A63", primarySoft: "#F7E7EB", accent: "#E59BAE", good: "#3E8E7E", bad: "#C2414F",
    chart: ["#9E4A63", "#E59BAE", "#F4C7B8", "#B5A1C9", "#8FB3C9", "#E8C07D", "#C98BA1", "#7E8FB8"],
  },
  lavender: {
    label: "Lavender", bg: "#F7F6FB", surface: "#FFFFFF", ink: "#2A2740", muted: "#76738C", line: "#E6E3F0",
    primary: "#5B4B9A", primarySoft: "#ECE9F7", accent: "#9F8BE0", good: "#2E8B6F", bad: "#D1495B",
    chart: ["#5B4B9A", "#9F8BE0", "#F2B5D4", "#7BC4C4", "#F6C28B", "#8EA8DB", "#C9B6E4", "#E58E9E"],
  },
  sand: {
    label: "Warm Sand", bg: "#FAF7F1", surface: "#FFFFFF", ink: "#2E2A24", muted: "#7D7468", line: "#ECE5D8",
    primary: "#8A6A3F", primarySoft: "#F4EDE2", accent: "#D49A5B", good: "#4F8A5B", bad: "#C2524A",
    chart: ["#8A6A3F", "#D49A5B", "#E9C99B", "#9DB4C0", "#C99A9A", "#A3A380", "#6F8FAF", "#D8B4A0"],
  },
  navy: {
    label: "Classic Navy", bg: "#F5F6F9", surface: "#FFFFFF", ink: "#141C2E", muted: "#667085", line: "#E1E5EC",
    primary: "#1E2F5C", primarySoft: "#E6EAF3", accent: "#C8423F", good: "#2E8B6F", bad: "#C8423F",
    chart: ["#1E2F5C", "#C8423F", "#7C93C3", "#F0B67F", "#A8B5CC", "#E28C86", "#5E7AA8", "#D9C4A0"],
  },
  mint: {
    label: "Fresh Mint", bg: "#F4F9F7", surface: "#FFFFFF", ink: "#17302A", muted: "#61776F", line: "#DCEAE4",
    primary: "#24745F", primarySoft: "#E2F1EB", accent: "#5FBF9F", good: "#24745F", bad: "#D1495B",
    chart: ["#24745F", "#5FBF9F", "#A8DCC8", "#F2B880", "#7FA7C9", "#E59BAE", "#C9B6E4", "#D8C27A"],
  },
  midnight: {
    label: "Midnight (dark)", bg: "#12151C", surface: "#1B2029", ink: "#ECEFF4", muted: "#9AA3B2", line: "#2A303B",
    primary: "#8FB3FF", primarySoft: "#232B3A", accent: "#F2A07B", good: "#5CC8A0", bad: "#FF7A85",
    chart: ["#8FB3FF", "#F2A07B", "#C3A6FF", "#5CC8A0", "#F7D079", "#FF9EB8", "#7FD3E8", "#B9C2D0"],
  },
};

export const THEME_KEYS = Object.keys(THEMES);

export function findTheme(text) {
  const t = String(text || "").toLowerCase();
  for (const k of THEME_KEYS) {
    const label = THEMES[k].label.toLowerCase();
    if (t.includes(k) || label.split(/[^a-z]+/).some((w) => w.length > 3 && t.includes(w))) return k;
  }
  if (/dark/.test(t)) return "midnight";
  if (/blue/.test(t)) return "ocean";
  if (/pink|rose/.test(t)) return "blush";
  if (/purple/.test(t)) return "lavender";
  if (/green/.test(t)) return "mint";
  if (/brown|beige|tan/.test(t)) return "sand";
  if (/orange|light|default/.test(t)) return "coral";
  return null;
}
