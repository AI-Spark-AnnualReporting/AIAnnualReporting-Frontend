import type { NextConfig } from "next"

// On an on-premises install the studio is served under one address together with the main app
// ("/studio"), and shipped as a small self-contained server. Both are set only by that build;
// unset, the config is exactly what it was.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined
const output = process.env.NEXT_OUTPUT === "standalone" ? ("standalone" as const) : undefined

const nextConfig: NextConfig = {
  experimental: {},
  basePath,
  output,
}

export default nextConfig
