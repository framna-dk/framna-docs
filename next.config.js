/** @type {import('next').NextConfig} */
const nextConfig = {
  // Output standalone to be used for Docker builds.
  output: 'standalone',
}

// A hosted dev preview can show the app in a sandboxed frame on another site.
// Requests from such a frame carry `Origin: null`, which Next.js rejects for
// Server Actions (used by the mock sign-in form). AUTH_EMBEDDED_COOKIES=true
// marks that local-development setup, so allow it there only.
if (process.env.AUTH_EMBEDDED_COOKIES === 'true') {
  nextConfig.experimental = {
    serverActions: {
      allowedOrigins: ['null'],
    },
  }
}

module.exports = nextConfig
