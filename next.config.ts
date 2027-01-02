import type { NextConfig } from "next";

const localPreview=process.env.NODE_ENV==='development' && process.env.CONCERTO_LOCAL_PREVIEW==='1';
const nextConfig: NextConfig = {
  ...(localPreview && process.env.PUBLIC_URL ? {allowedDevOrigins:[new URL(process.env.PUBLIC_URL).hostname]} : {}),
  async redirects(){return localPreview ? [{source:"/",destination:"/work-tracker/preview",permanent:false}] : [];},
  outputFileTracingIncludes: { "/products/go": ["./go-assets/*"] },
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
