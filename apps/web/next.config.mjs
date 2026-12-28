/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@meerafoodi/shared"],
  reactStrictMode: true,
};

export default nextConfig;
