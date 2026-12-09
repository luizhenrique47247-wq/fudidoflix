import { cpSync, existsSync, rmSync } from 'fs'
import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function copyDiscordPlugin() {
  return {
    name: 'copy-discord-to-dist',
    closeBundle() {
      const srcDir = resolve(process.cwd(), 'discord')
      const outDir = resolve(process.cwd(), 'dist', 'discord')
      if (!existsSync(srcDir)) return
      rmSync(outDir, { recursive: true, force: true })
      cpSync(srcDir, outDir, { recursive: true })
    }
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), copyDiscordPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
            return 'firebase'
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'icons'
          }
        }
      }
    }
  }
})
