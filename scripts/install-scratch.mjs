/**
 * 拉取 scratch-gui 预构建产物到 public/scratch，用于 Pad 端在线编程 POC。
 * 产物约 80MB，不纳入版本库（见 .gitignore）；部署机执行一次即可。
 *
 * 用法：node scripts/install-scratch.mjs [--force]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const GUI_VERSION = "5.2.16";
const REACT_VERSION = "16.14.0";
const root = process.cwd();
const dest = path.join(root, "public", "scratch");
const force = process.argv.includes("--force");

if (fs.existsSync(dest) && !force) {
  console.log(`已存在 ${path.relative(root, dest)}，跳过（--force 可重装）`);
  process.exit(0);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "scratch-install-"));
console.log(`下载 scratch-gui@${GUI_VERSION} 与 react@${REACT_VERSION} …`);

execFileSync(
  "npm",
  [
    "pack",
    `scratch-gui@${GUI_VERSION}`,
    `react@${REACT_VERSION}`,
    `react-dom@${REACT_VERSION}`,
    "--pack-destination",
    tmp,
  ],
  { stdio: "ignore", cwd: tmp },
);

const pick = (keyword) => {
  const file = fs.readdirSync(tmp).find((f) => f.endsWith(".tgz") && f.startsWith(keyword));
  if (!file) throw new Error(`未找到 ${keyword} 安装包`);
  return path.join(tmp, file);
};

const untar = (tgz, outDir) => {
  fs.mkdirSync(outDir, { recursive: true });
  execFileSync("tar", ["-xzf", tgz, "-C", outDir]);
  return path.join(outDir, "package");
};

const gui = untar(pick("scratch-gui-"), path.join(tmp, "gui"));
const react = untar(pick("react-16"), path.join(tmp, "react"));
const reactDom = untar(pick("react-dom-16"), path.join(tmp, "react-dom"));

fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });
fs.cpSync(path.join(gui, "dist"), dest, { recursive: true });

// React 16 的 UMD 包：scratch-gui 的 dist 把 react/react-dom 外部化了
for (const [pkg, file] of [
  [react, "react.production.min.js"],
  [reactDom, "react-dom.production.min.js"],
]) {
  const src = path.join(pkg, "umd", file);
  if (!fs.existsSync(src)) throw new Error(`缺少 ${src}`);
  fs.copyFileSync(src, path.join(dest, file));
}
fs.copyFileSync(path.join(gui, "LICENSE"), path.join(dest, "LICENSE-scratch-gui"));
fs.copyFileSync(path.join(gui, "TRADEMARK"), path.join(dest, "TRADEMARK-scratch-gui"));
fs.copyFileSync(path.join(react, "LICENSE"), path.join(dest, "LICENSE-react"));

// 去 sourcemap 与体积无关的调试文件
let removed = 0;
const strip = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) strip(full);
    else if (entry.name.endsWith(".map")) {
      fs.rmSync(full);
      removed += 1;
    }
  }
};
strip(dest);

const sizeMb = (dir) => {
  let total = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else total += fs.statSync(full).size;
    }
  };
  walk(dir);
  return (total / 1024 / 1024).toFixed(1);
};

fs.rmSync(tmp, { recursive: true, force: true });
console.log(
  `完成：${path.relative(root, dest)} 共 ${sizeMb(dest)} MB（已删 ${removed} 个 .map）`,
);
