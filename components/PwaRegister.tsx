"use client";

import { useEffect } from "react";

/** 注册 Service Worker：仅增强主屏启动与离线兜底，不影响在线答题 */
export function PwaRegister({ basePath }: { basePath: string }) {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker
        .register(`${basePath}/sw.js`, { scope: basePath || "/" })
        .catch(() => {
          // 注册失败不影响正常使用
        });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, [basePath]);
  return null;
}
