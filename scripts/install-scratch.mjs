/**
 * 拉取 scratch-gui 预构建产物到 public/scratch，用于 Pad 端在线编程 POC。
 * 产物约 80MB，不纳入版本库（见 .gitignore）；部署机执行一次即可。
 *
 * 同时下载默认项目与角色/背景/造型/声音库引用的 Scratch 资源到
 * public/scratch/asset-store，由 /scratch-assets 路由自托管，避免浏览器
 * 直连 assets.scratch.mit.edu 超时（国内网络不可达）。
 *
 * 用法：node scripts/install-scratch.mjs [--force]
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const GUI_VERSION = "5.2.16";
const REACT_VERSION = "16.14.0";
const ASSET_HOST = "assets.scratch.mit.edu";
// DoH 拿不到时回退到 Fastly CDN 节点（assets.scratch.mit.edu 线上实际 CNAME）
const ASSET_FALLBACK_IPS = ["140.248.166.133"];
// scratch-gui/src/lib/default-project 内的默认项目资源
const DEFAULT_PROJECT_ASSETS = [
  "0fb9be3e8397c983338cb71dc84d0b25.svg",
  "83a9787d4cb6f3b7632b4ddfebf74367.wav",
  "83c36d806dc92327b9e7049a565c6bff.wav",
  "bcf454acf82e4504149f7ffe07081dbc.svg",
  "cd21514d0531fdffb22204e0ec5ed84a.svg",
];

const root = process.cwd();
const dest = path.join(root, "public", "scratch");
const assetDir = path.join(dest, "asset-store");
const force = process.argv.includes("--force");

function installGui() {
  if (fs.existsSync(path.join(dest, "scratch-gui.js")) && !force) {
    console.log("已存在 public/scratch/scratch-gui.js，跳过 GUI 下载（--force 可重装）");
    return;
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
}

function patchGuiBundle() {
  const file = path.join(dest, "scratch-gui.js");
  if (!fs.existsSync(file)) throw new Error(`缺少 ${file}`);
  let source = fs.readFileSync(file, "utf8");
  let changed = 0;
  const replacements = [
    // 素材库缩略图/列表在打包时写死了 cdn.assets.scratch.mit.edu
    [
      "https://cdn.assets.scratch.mit.edu/internalapi/asset/",
      "./scratch-assets/internalapi/asset/",
    ],
    // assetHost 默认值兜底，确保宿主页未传时也走本地
    ["https://assets.scratch.mit.edu", "./scratch-assets"],
    // scratch-gui 打包时把 fetch-worker chunk 的路径写成 webpack publicPath "/"，
    // 且 npm 包 dist 根本没带这个 chunk（404）。Worker 加载失败不会报错，
    // 素材 fetch 会一直挂起（选角色/背景/声音后无反应）。直接禁用 Worker 工具，
    // scratch-storage 会自动回退到主线程 FetchTool。
    [
      "new Worker(new URL(__nested_webpack_require_133493__.p+__nested_webpack_require_133493__.u(836),__nested_webpack_require_133493__.b))",
      '(()=>{throw new Error("fetch-worker disabled: use FetchTool")})()',
    ],
  ];
  for (const [from, to] of replacements) {
    const parts = source.split(from);
    if (parts.length > 1) {
      changed += parts.length - 1;
      source = parts.join(to);
    }
  }
  if (changed > 0) {
    fs.writeFileSync(file, source);
    console.log(`已改写 scratch-gui.js 资源地址（${changed} 处）指向本地 ./scratch-assets`);
  }
}

function collectAssetNames() {
  const names = new Set(DEFAULT_PROJECT_ASSETS);
  // 递归抓取素材库 JSON 里所有 md5ext：
  // 角色有 costumes + sounds，背景/造型/声音条目自身带 md5ext，结构不统一。
  const walk = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
    } else if (value && typeof value === "object") {
      if (typeof value.md5ext === "string") names.add(value.md5ext);
      for (const item of Object.values(value)) walk(item);
    }
  };
  for (const lib of ["sprites", "backdrops", "costumes", "sounds"]) {
    const data = JSON.parse(fs.readFileSync(path.join(dest, "libraries", `${lib}.json`), "utf8"));
    walk(data);
  }
  return [...names];
}

async function resolveAssetIps() {
  try {
    const res = await fetch(`https://doh.pub/dns-query?name=${ASSET_HOST}&type=A`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = await res.json();
      const ips = (data.Answer ?? []).filter((a) => a.type === 1).map((a) => a.data);
      if (ips.length > 0) return ips;
    }
  } catch {
    // 回落默认 IP
  }
  return ASSET_FALLBACK_IPS;
}

function downloadAsset(name, ips) {
  const target = path.join(assetDir, name);

  return new Promise((resolve, reject) => {
    let attempt = 0;
    let lastError = "unknown";

    const next = () => {
      if (attempt >= ips.length * 2) {
        reject(new Error(`${name} 下载失败：${lastError}`));
        return;
      }
      const ip = ips[attempt % ips.length];
      attempt += 1;

      const req = http.get(
        {
          host: ip,
          port: 80,
          path: `/internalapi/asset/${name}/get/`,
          headers: {
            Host: ASSET_HOST,
            "User-Agent": "kids-coding-scratch-install",
            Connection: "close",
          },
          timeout: 15000,
        },
        (res) => {
          if (res.statusCode !== 200) {
            lastError = `HTTP ${res.statusCode}`;
            res.resume();
            next();
            return;
          }
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () => {
            const buf = Buffer.concat(chunks);
            // Scratch 资源文件名即内容 md5，校验可同时防止明文 HTTP 被篡改
            const md5 = crypto.createHash("md5").update(buf).digest("hex");
            if (md5 !== name.split(".")[0]) {
              lastError = `md5 不一致（期望 ${name.split(".")[0]}，实际 ${md5}）`;
              next();
              return;
            }
            const tmpFile = `${target}.tmp-${process.pid}`;
            fs.writeFileSync(tmpFile, buf);
            fs.renameSync(tmpFile, target);
            resolve(buf.length);
          });
        },
      );
      req.on("timeout", () => {
        lastError = "超时";
        req.destroy();
      });
      req.on("error", (e) => {
        lastError = e.message;
        next();
      });
    };

    next();
  });
}

async function installAssets() {
  fs.mkdirSync(assetDir, { recursive: true });
  const names = collectAssetNames();
  const missing = names.filter((n) => force || !fs.existsSync(path.join(assetDir, n)));
  if (missing.length === 0) {
    console.log(`Scratch 资源已就绪：${names.length} 个（${path.relative(root, assetDir)}）`);
    return;
  }

  const ips = await resolveAssetIps();
  console.log(`下载 Scratch 默认项目与素材库资源：${missing.length}/${names.length} 个 …`);

  const queue = [...missing];
  let done = 0;
  let bytes = 0;
  const errors = [];

  const workers = Array.from({ length: 16 }, async () => {
    while (queue.length > 0) {
      const name = queue.pop();
      try {
        const size = await downloadAsset(name, ips);
        bytes += size;
      } catch (e) {
        errors.push(e instanceof Error ? e.message : String(e));
      }
      done += 1;
      if (done % 200 === 0 || done === missing.length) {
        console.log(`  进度 ${done}/${missing.length}`);
      }
    }
  });
  await Promise.all(workers);

  if (errors.length > 0) {
    throw new Error(
      `Scratch 资源下载失败 ${errors.length} 个：${errors.slice(0, 3).join("；")}`,
    );
  }
  console.log(
    `Scratch 资源完成：${missing.length} 个，共 ${(bytes / 1024 / 1024).toFixed(1)} MB`,
  );
}

installGui();
patchGuiBundle();
await installAssets();
