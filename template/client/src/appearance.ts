// Appearance configuration for 我的云盘 (v9): four UI templates,
// light/dark/system mode, and large/small album layout. The three
// choices are independent and never overwrite each other.
//
// Deployment defaults live in exactly one place (DEPLOYMENT_DEFAULTS
// below). A new private deployment may specify its own combination
// in the prompt handed to Muse, e.g. 「默认外观：艺廊留白 / 黑夜 / 大图」
// — the builder then changes only this constant. When nothing is
// specified, a brand-new (empty) drive shows a skippable first-run
// appearance picker; skipping adopts these defaults. The owner's
// saved preference (stored server-side in this Space's settings
// table, owner-only, with a local cache for instant paint) always
// wins over the deployment defaults.
//
// Visual values follow the owner's reference mockups; no demo data,
// counts, dates or ratios from the mockups are used anywhere.

import { localKey } from "./localScope";

export type TemplateId = "sky" | "gallery" | "mist" | "pro";
export type ModePref = "light" | "dark" | "system";
export type AlbumSize = "large" | "small";

export type Appearance = {
  template: TemplateId;
  mode: ModePref;
  album: AlbumSize;
};

/** Single source of deployment defaults: 晴空极简 / 跟随系统 / 大图. */
export const DEPLOYMENT_DEFAULTS: Appearance = {
  template: "sky",
  mode: "system",
  album: "large",
};

export const APPEARANCE_STORAGE_KEY = localKey("appearance-v1");
export const APPEARANCE_SEEN_KEY = localKey("appearance-seen-v1");

export type TemplateMeta = {
  id: TemplateId;
  name: string;
  desc: string;
  // Light-mode swatch values for the local schematic preview cards
  // (mirrors theme.css; schematic only, never real content).
  swatch: { bg: string; panel: string; accent: string; line: string; fg: string; dim: string };
};

export const TEMPLATES: TemplateMeta[] = [
  {
    id: "sky",
    name: "晴空极简",
    desc: "白底蓝钮，细分隔线",
    swatch: { bg: "#ffffff", panel: "#f4f7fc", accent: "#175fe4", line: "#e5eaf2", fg: "#15243b", dim: "#60708a" },
  },
  {
    id: "gallery",
    name: "艺廊留白",
    desc: "暖白陶棕，下划线导航",
    swatch: { bg: "#faf7f1", panel: "#f2ede5", accent: "#a04628", line: "#ded6ca", fg: "#32291f", dim: "#79685c" },
  },
  {
    id: "mist",
    name: "雾森卡片",
    desc: "灰绿圆角，胶囊导航",
    swatch: { bg: "#edf4ef", panel: "#ffffff", accent: "#06745a", line: "#d7e6df", fg: "#183f36", dim: "#527367" },
  },
  {
    id: "pro",
    name: "专业文件库",
    desc: "冷灰靛蓝，紧凑列宽",
    swatch: { bg: "#f6f7fb", panel: "#ebeef6", accent: "#5145cd", line: "#dce0eb", fg: "#1d2438", dim: "#5a6177" },
  },
];

export function templateName(id: TemplateId): string {
  return TEMPLATES.find((t) => t.id === id)?.name ?? "晴空极简";
}

export const MODE_OPTIONS: { id: ModePref; label: string }[] = [
  { id: "light", label: "白天" },
  { id: "dark", label: "黑夜" },
  { id: "system", label: "跟随系统" },
];

export const ALBUM_OPTIONS: { id: AlbumSize; label: string }[] = [
  { id: "large", label: "大图" },
  { id: "small", label: "小图" },
];

const TEMPLATE_IDS: TemplateId[] = ["sky", "gallery", "mist", "pro"];
const MODE_IDS: ModePref[] = ["light", "dark", "system"];
const ALBUM_IDS: AlbumSize[] = ["large", "small"];

/** Validate an untrusted stored value; null when not a full choice. */
export function parseAppearance(value: unknown): Appearance | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const template = TEMPLATE_IDS.find((id) => id === record.template);
  const mode = MODE_IDS.find((id) => id === record.mode);
  const album = ALBUM_IDS.find((id) => id === record.album);
  if (!template || !mode || !album) return null;
  return { template, mode, album };
}

export function resolveDark(mode: ModePref, systemDark: boolean): boolean {
  return mode === "dark" || (mode === "system" && systemDark);
}

/**
 * 大图 square-grid column count from the actual album content width:
 * ~950px photo area → 5 columns (≈187px cells, 4px gaps), phone
 * 390px → 3, in between → 4. Resizing only reflows; it never
 * switches the 大图/小图 choice itself.
 */
export function albumColumns(containerWidth: number): number {
  if (containerWidth >= 760) return 5;
  if (containerWidth >= 560) return 4;
  return 3;
}

export type JustifiedRow = {
  height: number;
  items: { index: number; width: number }[];
};

/**
 * 小图 justified rows from real aspect ratios: equal-height rows
 * preserving each photo's ratio, full rows scaled to the container
 * width, the last row left-aligned at (never above) target height
 * so a single photo is not stretched across the row. When exactly
 * one photo would remain for the last row and merging it into the
 * previous row keeps that row at or above 76% of the target height,
 * it is merged instead of sitting alone.
 */
export function justifiedLayout(
  ratios: number[],
  containerWidth: number,
  targetHeight: number,
  gap = 4,
): JustifiedRow[] {
  if (containerWidth <= 0 || ratios.length === 0) return [];
  const rows: JustifiedRow[] = [];
  let start = 0;
  while (start < ratios.length) {
    let end = start;
    let ratioSum = 0;
    // Grow the row until it would fill the width at target height.
    do {
      ratioSum += ratios[end] ?? 1;
      end++;
    } while (
      end < ratios.length &&
      ratioSum * targetHeight + gap * (end - start - 1) < containerWidth
    );
    const isLast = end === ratios.length;
    // One photo left over after this row: merge it in when the
    // merged row height stays >= 76% of target.
    if (!isLast && end === ratios.length - 1) {
      const mergedSum = ratioSum + (ratios[end] ?? 1);
      const mergedHeight =
        (containerWidth - gap * (end - start)) / mergedSum;
      if (mergedHeight >= targetHeight * 0.76) {
        ratioSum = mergedSum;
        end++;
      }
    }
    const count = end - start;
    const gaps = gap * (count - 1);
    let height =
      end === ratios.length && count > 0 && ratioSum * targetHeight + gaps < containerWidth
        ? targetHeight
        : (containerWidth - gaps) / ratioSum;
    // Never taller than target, never wider than the container
    // (a lone panorama shrinks to fit).
    height = Math.min(height, targetHeight, containerWidth / ratioSum);
    const items: { index: number; width: number }[] = [];
    for (let i = start; i < end; i++) {
      items.push({
        index: i,
        width: Math.min(containerWidth, (ratios[i] ?? 1) * height),
      });
    }
    rows.push({ height, items });
    start = end;
  }
  return rows;
}

/** Guidance shown in 设置 → 外观 for people deploying their own copy. */
export const DEPLOYMENT_GUIDE =
  "新建自己的私人云盘时，可在交给 Muse 的提示中写明默认外观，例如「默认外观：艺廊留白 / 黑夜 / 大图」（模板 / 模式 / 照片布局，任选其一或全部）；未写明时首次打开会显示可跳过的外观选择，跳过即采用晴空极简 / 跟随系统 / 大图。部署默认值只改 appearance.ts 中的 DEPLOYMENT_DEFAULTS 一处；本人保存过的选择始终优先。";
