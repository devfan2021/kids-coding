/**
 * 安装浏览器端 Python 运行时（Pyodide）静态文件到 public/python/pyodide。
 * 产物约 12MB，不纳入版本库（见 .gitignore）；部署机执行一次即可。
 *
 * 用法：node scripts/install-python-runtime.mjs [--force]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PYODIDE_VERSION = "0.28.2";
const root = process.cwd();
const dest = path.join(root, "public", "python", "pyodide");
const force = process.argv.includes("--force");

const FILES = [
  "pyodide.js",
  "pyodide.asm.js",
  "pyodide.asm.wasm",
  "python_stdlib.zip",
  "pyodide-lock.json",
  "package.json",
];

if (!force && FILES.every((f) => fs.existsSync(path.join(dest, f)))) {
  console.log("Python 运行时已就绪：public/python/pyodide（--force 可重装）");
  process.exit(0);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pyodide-install-"));
try {
  console.log(`下载 pyodide@${PYODIDE_VERSION} …`);
  execFileSync("npm", ["pack", `pyodide@${PYODIDE_VERSION}`, "--pack-destination", tmp], {
    stdio: "ignore",
    cwd: tmp,
  });
  const tgz = fs
    .readdirSync(tmp)
    .find((f) => f.endsWith(".tgz") && f.startsWith(`pyodide-${PYODIDE_VERSION}`));
  if (!tgz) throw new Error("未找到 pyodide 安装包");

  const extracted = path.join(tmp, "package");
  fs.mkdirSync(extracted, { recursive: true });
  execFileSync("tar", ["-xzf", path.join(tmp, tgz), "-C", tmp, "--strip-components=1"], {
    cwd: tmp,
  });

  // npm pack 解压后目录为 tmp/package；--strip-components=1 已把 package 内容放到 tmp。
  // 若 tar 未生成 package 子目录，content 实际就在 tmp 本身。
  const contentDir = FILES.every((f) => fs.existsSync(path.join(tmp, f)))
    ? tmp
    : extracted;

  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  let bytes = 0;
  for (const f of FILES) {
    const src = path.join(contentDir, f);
    if (!fs.existsSync(src)) throw new Error(`pyodide 缺少文件：${f}`);
    const out = path.join(dest, f);
    fs.copyFileSync(src, out);
    bytes += fs.statSync(out).size;
  }
  console.log(
    `Python 运行时完成：public/python/pyodide 共 ${(bytes / 1024 / 1024).toFixed(1)} MB（pyodide@${PYODIDE_VERSION}）`,
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
