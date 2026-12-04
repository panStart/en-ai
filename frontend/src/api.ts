// API 地址适配层
// 开发：Vite 代理把 /api 转到后端 :4000，base 为空即可
// 生产：前端部署在 Vercel（不同域名），需直连后端公网域名，用 VITE_API_BASE 配置
const API_BASE = import.meta.env.VITE_API_BASE ?? "";

export async function fetchJSON<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  return res.json() as Promise<T>;
}
