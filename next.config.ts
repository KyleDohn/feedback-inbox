import type { NextConfig } from "next";

const config: NextConfig = {
  // `pnpm dogfood` runs a second dev server next to `pnpm dev`, so it needs its own build dir.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  serverExternalPackages: ["pg", "pg-boss"],
};

export default config;
