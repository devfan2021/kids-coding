import nextEnv from "@next/env";

// 以 .env 为 BASE_PATH 唯一配置源：构建配置与前端运行时统一从环境变量读取
const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());
const basePath = (process.env.BASE_PATH ?? "").replace(/\/+$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 子路径部署：nginx 下与其他应用共用 80 端口 / 同一 IP，不使用根路径
  basePath: basePath || undefined,
  // Next 只自动向浏览器暴露 NEXT_PUBLIC_*，这里把构建期 BASE_PATH 注入客户端
  env: { BASE_PATH: basePath },
};

export default nextConfig;
