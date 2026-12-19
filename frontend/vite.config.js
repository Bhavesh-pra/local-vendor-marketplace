import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  preview: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/api(?=\/)/, ''),
        configure(proxy) {
          // Local preview serves the storefront and API on one origin.
          proxy.on('proxyReq', (request, incoming) => {
            if (incoming.headers.origin === 'http://' + incoming.headers.host) {
              request.setHeader('origin', 'http://127.0.0.1:3000')
            }
          })
        },
      },
      '/uploads': 'http://127.0.0.1:3000',
    },
  },
})
