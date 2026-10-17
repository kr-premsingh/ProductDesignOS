/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@productdesignos/ui"],
  images: {
    remotePatterns: [{ protocol: "https", hostname: "picsum.photos" }]
  },
  // Proxy all product API calls through the Rust core API, keeping browser
  // requests same-origin and avoiding CORS or hardcoded service hosts.
  async rewrites() {
    const coreApiUrl = process.env.CORE_API_URL || "http://localhost:4100";
    return [
      { source: "/core-api/:path*", destination: `${coreApiUrl}/:path*` }
    ];
  }
};

export default nextConfig;
