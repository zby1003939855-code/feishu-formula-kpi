import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  base: './', // 请勿删除此语句，否则飞书仪表盘/应用插件将部署失败
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5175
  },
  build: {
    outDir: 'dist',
    sourcemap: false
  }
});
