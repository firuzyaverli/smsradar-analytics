import { defineConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: { index: './src/main.js' },
  },
  resolve: {
    alias: { '@': './src' },
  },
  html: {
    template: './index.html',
    title: 'SMSRadar Analytics',
    meta: { description: 'SMSRadar Analytics — daxili statistika paneli' },
  },
  server: {
    port: 5180,
    strictPort: true,
    open: true,
    historyApiFallback: true,
  },
})
