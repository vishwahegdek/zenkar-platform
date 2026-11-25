import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

// Code shared with the Android app (estimation engine, formatting) [MOB-02]
const sharedRoot = fileURLToPath(new URL('../packages/shared', import.meta.url))
const sharedDir = `${sharedRoot}/src`

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    react()
  ],
  resolve: {
    alias: {
      '@zenkar/shared': sharedDir,
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    fs: {
      // allow the dev server to serve ../packages/shared
      allow: ['.', sharedRoot],
    },
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL || 'http://localhost:3000',
        changeOrigin: true,
      }
    }
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    css: true,
    include: [
      'src/**/*.{test,spec}.{js,ts,jsx,tsx}',
      '../packages/shared/test/**/*.test.js',
    ],
    exclude: ['e2e/**', 'node_modules/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
    },
  }
})
