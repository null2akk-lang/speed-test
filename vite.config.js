import { defineConfig } from 'vite'

// Обычный статический сайт без фреймворка: Vite только собирает файлы в dist/.
export default defineConfig({
  server: { port: 3000 },
})
