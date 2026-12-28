/** @type {import('next').NextConfig} */
const rawBasePath = process.env.BASE_PATH ?? "/kids-coding";
const basePath = rawBasePath.replace(/\/+$/, "");

const nextConfig = {
  // 子路径部署：nginx 下与其他应用共用 80 端口 / 同一 IP，不使用根路径
  basePath: basePath || undefined,
};

export default nextConfig;
