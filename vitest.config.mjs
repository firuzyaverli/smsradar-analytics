import path from 'node:path'
import { transformWithOxc } from 'vite'
import { defineConfig } from 'vitest/config'

/** The project keeps React components in .js files: compile JSX in src/**\/*.js before Vite parses them. */
const jsxInJs = {
  name: 'jsx-in-js',
  enforce: 'pre',
  async transform(code, id) {
    if (!/[/]src[/].*\.js$/.test(id) || id.includes('node_modules')) return null
    const result = await transformWithOxc(code, id, { lang: 'jsx', jsx: { runtime: 'automatic' } })
    return { code: result.code, map: result.map }
  },
}

export default defineConfig({
  plugins: [jsxInJs],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.js'],
    css: false,
    // Each worker builds the demo dataset once (cold start); with every file in parallel that
    // first test can take well over the 5 s default. Real hangs are still caught.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // A quarter of the cores: the demo base covers 01.01.2026 – today (08.12.2026), and with half
    // the cores the per-worker builds starved each other (117 s and first-test timeouts vs 63 s).
    maxWorkers: '25%',
  },
})
