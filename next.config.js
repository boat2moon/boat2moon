/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  images: {
    // Cloudflare 预览阶段先关闭 Next 图片优化，避免依赖付费 Images 转换；
    // 本地静态资源仍正常展示，后续可切换 Cloudflare Images binding。
    unoptimized: true,
  },
  /** 裸域 → www 301 重定向，统一入口避免 SEO 重复内容 */
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "boat2moon.com" }],
        destination: "https://www.boat2moon.com/:path*",
        permanent: true,
      },
    ];
  },
};

module.exports = nextConfig;
