import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Runs the API Worker (with a local D1 in .wrangler/) inside `pnpm dev`.
    // Local development never touches the car wash's Cloudflare account.
    cloudflare({ remoteBindings: false }),
  ],
  resolve: { alias: { '@': '/src', '@shared': '/shared' } },
})
