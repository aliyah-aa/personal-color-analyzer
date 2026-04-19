import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@tensorflow/tfjs", "@tensorflow-models/blazeface"],
};

export default nextConfig;
