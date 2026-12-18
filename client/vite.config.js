import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Strips legacy .woff and .ttf fallbacks from KaTeX's stylesheet so builds ship
 * modern .woff2 fonts only (all target browsers support woff2).
 */
function katexWoff2Only() {
  return {
    name: 'katex-woff2-only',
    enforce: 'pre',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').endsWith('katex/dist/katex.min.css')) {
        return null
      }
      return code.replace(
        /,url\(fonts\/[^)]+\.(?:woff|ttf)\)\s*format\("(?:woff|truetype)"\)/g,
        ''
      )
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    katexWoff2Only(),
    tailwindcss(),
    react(),
  ],
})
