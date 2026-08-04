import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Keep native binary path resolution intact under Turbopack/webpack.
  serverExternalPackages: ["ffmpeg-static"],
  turbopack: {
    root: projectRoot,
  },
};

export default nextConfig;
