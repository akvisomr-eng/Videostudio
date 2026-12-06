/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Preview sandbox memakai domain proxy (host *.e2b.app)
  allowedDevOrigins: ["*.e2b.app", "localhost", "127.0.0.1"],
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
  // `next build` dan `next dev` memakai folder .next yang sama, sehingga
  // menjalankan build saat dev server hidup menghapus chunk dev dan halaman
  // jadi error "Cannot find module './xxx.js'" (tampilan rusak/500).
  // Karena itu `npm run build` menulis ke .next-build (lihat package.json),
  // sementara dev tetap memakai .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Preview sandbox (e2b) melayani app lewat host proxy.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "ALLOWALL" },
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
        ],
      },
    ];
  },
};

export default nextConfig;
