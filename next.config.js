/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep local auth redirects on the host that owns the browser's cookies.
  // Next otherwise rewrites 127.0.0.1 to localhost in middleware.
  skipMiddlewareUrlNormalize: process.env.NODE_ENV === "development",
  eslint: {
    // TODO: Fix existing ESLint errors then set to false
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  webpack(config) {
    // shader support
    config.module.rules.push({
      test: /\.(glsl|vs|fs|vert|frag)$/,
      exclude: /node_modules/,
      use: ["raw-loader", "glslify-loader"],
    });
    return config;
  },
  images: {
    domains: [
      "i.pravatar.cc",
      "jbbyipqzjsfnekfscvis.supabase.co",
      "pqlkkgtbvaegqqqnozvl.supabase.co",
      "pbs.twimg.com",
      "media.licdn.com",
      "unavatar.io",
      // Nitter instances for X profile images
      "nitter.poast.org",
      "nitter.privacydev.net",
      "nitter.woodland.cafe",
    ],
  },
  experimental: { serverActions: true },
  async headers() {
    return [
      {
        // CORS headers for Chrome extension API access
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Credentials", value: "true" },
          { key: "Access-Control-Allow-Origin", value: process.env.CORS_ALLOWED_ORIGIN || "https://labs.hearth.ai" },
          { key: "Access-Control-Allow-Methods", value: "GET,DELETE,PATCH,POST,PUT,OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/privacy-policy",
        destination: "/privacy",
        permanent: true,
      },
      {
        source: "/security",
        destination: "/privacy",
        permanent: true,
      },
    ];
  },
};

module.exports = nextConfig;
