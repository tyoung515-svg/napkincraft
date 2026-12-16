import { defineConfig } from 'vite'
export default defineConfig({
  build: {
    // Three.js is the primary view, so its renderer is needed at startup.
    chunkSizeWarningLimit: 650
  }
})
