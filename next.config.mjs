/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  turbopack: {
    // Prompty z katalogu prompts/ trafiają do aplikacji jako tekst.
    rules: { '*.md': { type: 'text' } },
  },
  experimental: {
    agentUpgrade: 'security',
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
