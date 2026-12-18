/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export: the whole site is plain HTML/JS, deployable anywhere (Vercel, GitHub Pages, S3).
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
};
export default nextConfig;
