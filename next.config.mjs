/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  experimental: {
    agentUpgrade: 'security',
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
