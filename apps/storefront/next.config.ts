import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@dff/design-tokens", "@dff/ui", "@dff/contracts", "@dff/validation"],
};

export default nextConfig;
