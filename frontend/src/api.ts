// API 地址适配层 + 登录态管理
const API_BASE = import.meta.env.VITE_API_BASE ?? "";

// token 管理
const TOKEN_KEY = "en-ai-token";
export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}
export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

// 统一 fetch：自动带 token，401 自动跳登录
export async function fetchJSON<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { ...(init?.headers as Record<string, string>) };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (res.status === 401) {
    clearToken();
    // 跳登录页（非登录页本身）
    if (!window.location.pathname.startsWith("/login")) {
      window.location.href = "/login";
    }
    throw new Error("未登录");
  }
  return res.json() as Promise<T>;
}
