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

// 跳转登录页（防重复跳转）
let isRedirecting = false;
function redirectToLogin() {
  if (isRedirecting) return;
  isRedirecting = true;
  clearToken();
  if (!window.location.pathname.startsWith("/login")) {
    window.location.href = "/login";
  }
  setTimeout(() => { isRedirecting = false; }, 1000);
}

// 统一 fetch：自动带 token，401/登录失败自动跳登录页
export async function fetchJSON<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { ...(init?.headers as Record<string, string>) };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  try {
    const res = await fetch(`${API_BASE}${path}`, { ...init, headers });

    // 401 = 未登录，自动跳转
    if (res.status === 401) {
      redirectToLogin();
      throw new Error("未登录");
    }

    const data = await res.json();

    // 检查响应体里的登录失败（有些接口可能返回 200 但 body 含 error）
    if (data && data.error === "未登录") {
      redirectToLogin();
      throw new Error("未登录");
    }

    return data as T;
  } catch (e) {
    // 网络错误（服务器不可达等）
    if (e instanceof TypeError && e.message.includes("fetch")) {
      throw new Error("网络错误，无法连接服务器");
    }
    throw e;
  }
}
