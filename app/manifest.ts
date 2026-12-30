import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/lib/base-path";

export default function manifest(): MetadataRoute.Manifest {
  // Next 的 basePath 根页面实际地址是不带尾斜杠的 `/kids-coding`，与 SW scope 保持一致
  const root = BASE_PATH || "/";
  return {
    name: "编程与信息素养真题练习",
    short_name: "编程与信息素养",
    description: "少儿编程等级考试与信息素养大赛真题练习、赛事说明、官方文件与规则解读视频",
    lang: "zh-CN",
    start_url: root,
    scope: root,
    display: "standalone",
    orientation: "any",
    background_color: "#f6f7f9",
    theme_color: "#4b3fe3",
    icons: [
      {
        src: `${BASE_PATH}/icons/icon-192.png`,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `${BASE_PATH}/icons/icon-512.png`,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `${BASE_PATH}/icons/icon-maskable-512.png`,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
