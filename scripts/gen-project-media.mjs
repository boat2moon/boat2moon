#!/usr/bin/env node

/**
 * 自动生成每个项目的 _media.ts。
 *
 * 媒体来源有两处：
 *  1. src/assets/projects/<dir>/ 下的静态图片（webp/png/jpg/avif/svg，走 next/image 静态导入）
 *  2. public/videos/projects/<dir>/ 下的视频（mp4/webm/mov，GIF 转换而来，按 URL 引用）
 *     每个视频可配同名 <base>.poster.webp 首帧占位图，并标记 gifLike（无控制条、自动循环）。
 *
 * 两类媒体按「文件名（去扩展名）」排序合并，保持原有展示顺序。
 * 若某图片与某视频同名（如 ai-island.webp 已转为 ai-island.mp4），优先使用视频。
 *
 * 用法: node scripts/gen-project-media.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const assetsDir = path.join(projectRoot, "src", "assets", "projects");
const publicVideosDir = path.join(projectRoot, "public", "videos", "projects");

const IMAGE_EXTS = new Set([".webp", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".avif"]);
const VIDEO_EXTS = new Set([".mp4", ".webm", ".mov"]);

function listSubDirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
}

function generateBarrel(dirName) {
  const imgDir = path.join(assetsDir, dirName);
  const vidDir = path.join(publicVideosDir, dirName);

  // 收集视频（含 poster 探测）
  const videoFiles = fs.existsSync(vidDir)
    ? fs.readdirSync(vidDir).filter((f) => VIDEO_EXTS.has(path.extname(f).toLowerCase()))
    : [];
  const videoByBase = new Map();
  videoFiles.forEach((file) => {
    const base = path.basename(file, path.extname(file));
    const posterFile = `${base}.poster.webp`;
    const hasPoster = fs.existsSync(path.join(vidDir, posterFile));
    videoByBase.set(base, {
      src: `/videos/projects/${dirName}/${file}`,
      poster: hasPoster ? `/videos/projects/${dirName}/${posterFile}` : undefined,
    });
  });

  // 收集图片（排除与视频同名者，排除 _ 前缀与 poster）
  const imageFiles = fs.existsSync(imgDir)
    ? fs.readdirSync(imgDir).filter((f) => {
        const ext = path.extname(f).toLowerCase();
        if (!IMAGE_EXTS.has(ext) || f.startsWith("_")) return false;
        const base = path.basename(f, ext);
        return !videoByBase.has(base); // 同名视频优先
      })
    : [];

  // 合并条目，按 base 排序
  const entries = [
    ...videoFiles.map((f) => ({ base: path.basename(f, path.extname(f)), kind: "video" })),
    ...imageFiles.map((f) => ({ base: path.basename(f, path.extname(f)), kind: "image", file: f })),
  ].sort((a, b) => (a.base < b.base ? -1 : a.base > b.base ? 1 : 0));

  if (entries.length === 0) {
    console.warn(`⚠️  无媒体文件，跳过: ${dirName}`);
    return;
  }

  const imports = [];
  const items = [];
  let imgIdx = 0;

  entries.forEach((entry) => {
    if (entry.kind === "video") {
      const v = videoByBase.get(entry.base);
      const posterPart = v.poster ? `, poster: "${v.poster}"` : "";
      items.push(`  { type: "video", src: "${v.src}"${posterPart}, gifLike: true }`);
    } else {
      const varName = `media${imgIdx++}`;
      imports.push(`import ${varName} from "./${entry.file}";`);
      items.push(`  { type: "image", src: ${varName} }`);
    }
  });

  const content = `// ⚠️ 此文件由 scripts/gen-project-media.mjs 自动生成，请勿手动编辑。
// 运行 \`node scripts/gen-project-media.mjs\` 或 \`npm run gen:media\` 重新生成。

import { type MediaItem } from "@/components/home/ProjectCarousel";

${imports.join("\n")}

const media: MediaItem[] = [
${items.join(",\n")},
];

export default media;
`;

  // _media.ts 始终写在 src/assets/projects/<dir> 下（保持 data/home.ts 的导入路径不变）
  fs.mkdirSync(imgDir, { recursive: true });
  const outPath = path.join(imgDir, "_media.ts");
  fs.writeFileSync(outPath, content, "utf-8");
  console.log(`✅ 已生成: ${path.relative(projectRoot, outPath)} (${entries.length} 项)`);
}

console.log("📦 开始扫描项目媒体文件...\n");
const dirs = [...new Set([...listSubDirs(assetsDir), ...listSubDirs(publicVideosDir)])];
dirs.forEach(generateBarrel);
console.log("\n🎉 完成！");
