import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// Google AdSense site ownership (see src/lib/adsense.ts). With
// VITE_ADSENSE_CLIENT set, every page gets the google-adsense-account meta tag
// and the build emits /ads.txt; unset, neither exists. The ad script itself is
// loaded only by <AdSlot> on marketing pages.
function adsense(mode: string): Plugin {
  const raw = loadEnv(mode, process.cwd(), 'VITE_').VITE_ADSENSE_CLIENT?.trim() ?? ''
  const client = /^ca-pub-\d{10,20}$/.test(raw) ? raw : null
  const adsTxt = client ? `google.com, ${client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n` : null
  return {
    name: 'codeshare-adsense',
    transformIndexHtml() {
      return client
        ? [{ tag: 'meta', attrs: { name: 'google-adsense-account', content: client }, injectTo: 'head' }]
        : []
    },
    configureServer(server) {
      server.middlewares.use('/ads.txt', (_req, res, next) => {
        if (!adsTxt) return next()
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end(adsTxt)
      })
    },
    generateBundle() {
      if (adsTxt) this.emitFile({ type: 'asset', fileName: 'ads.txt', source: adsTxt })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), adsense(mode)],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test-setup.ts',
    // Vitest's default excludes don't cover .claude/ -- a Claude Code
    // worktree nested there (e.g. .claude/worktrees/<name>/) has its own
    // full src/ tree, and without this it gets double-discovered and
    // double-run alongside the real one.
    // e2e/ holds Playwright real-browser specs (npm run test:browser).
    exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**', 'e2e/**'],
  },
}))
