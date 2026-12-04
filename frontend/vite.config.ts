import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // 把 /api 请求代理到后端 Koa（:4000），前端即可直接 fetch("/api/...")
    // 避免 CORS 问题；同时也演示了"开发期代理"这一常见手段
    proxy: {
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
});
