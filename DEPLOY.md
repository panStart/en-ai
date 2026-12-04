# 部署上线指南

前后端分离部署：
- **后端（Koa）** → Render（能跑 Node 常驻进程，免费档）
- **前端（React 静态）** → Vercel（静态托管，免费）

> 学习要点：前端是"静态文件托管"，后端是"常驻进程托管"——这是前后端分离部署的核心区别。

## 前置：把代码推到 GitHub

1. 在 GitHub 新建一个空仓库，如 `en-ai`（不要勾选 README/gitignore，保持空）
2. 本地执行（把 `<你的GitHub用户名>` 换掉）：

```bash
cd /Users/panchaoheng/study/en-ai
git remote add origin git@github.com:<你的GitHub用户名>/en-ai.git
git push -u origin main
```

> 没有 SSH key 可用 HTTPS：`https://github.com/<用户名>/en-ai.git`

---

## 第一步：部署后端到 Render

1. 注册 https://render.com （可用 GitHub 账号登录）
2. New → **Web Service** → 连接你的 GitHub 仓库 `en-ai`
3. 关键配置：

| 项 | 值 |
|----|----|
| Name | `en-ai-backend` |
| Root Directory | `backend` |
| Build Command | `pnpm install && pnpm build` |
| Start Command | `pnpm start` |
| Instance Type | Free |

4. 环境变量（Environment）：先加一条
   - `CORS_ORIGIN` = `*`（暂时允许所有，前端部署后再改回 Vercel 域名）
5. Create Web Service → 等几分钟构建部署
6. 拿到后端公网域名，如 `https://en-ai-backend.onrender.com`
7. 验证：

```bash
curl https://en-ai-backend.onrender.com/api/tip
curl https://en-ai-backend.onrender.com/api/schedule
```

> Render 免费档：服务 15 分钟无请求会休眠，首次唤醒慢（约 30–60 秒），正常现象。

---

## 第二步：部署前端到 Vercel

1. 注册 https://vercel.com （用 GitHub 账号登录）
2. Add New → **Project** → Import 你的 GitHub 仓库 `en-ai`
3. 关键配置：

| 项 | 值 |
|----|----|
| Root Directory | `frontend` |
| Framework Preset | Vite（自动识别） |
| Build Command | `pnpm build`（自动） |
| Output Directory | `dist`（自动） |
| Install Command | `pnpm install`（自动） |

4. 环境变量（Environment Variables）：加一条
   - `VITE_API_BASE` = `https://en-ai-backend.onrender.com`（上一步拿到的后端域名）
5. Deploy → 等约 1 分钟
6. 拿到前端公网域名，如 `https://en-ai.vercel.app`
7. 浏览器打开，应能看到首页、拉到时间表

---

## 第三步：收紧 CORS（安全收尾）

前端有了固定域名后，把后端 CORS 收紧到只允许你的前端：

1. 回 Render → `en-ai-backend` → Environment
2. 把 `CORS_ORIGIN` 改成你的 Vercel 域名，如 `https://en-ai.vercel.app`
3. 保存 → Render 自动重新部署后端
4. 回前端域名刷新，确认仍能正常拉接口

---

## 验证清单

- [ ] 访问 `https://<vercel域名>/` 看到首页、显示推送时间
- [ ] 访问 `https://<vercel域名>/admin` 能改时间并保存（注意：Render 免费档文件系统不持久，重启后 schedule 回默认——这是后续换数据库的动机）
- [ ] 到设定时间，首页右下角弹语法卡

## 已知限制（MVP）

- Render 免费档**文件系统不持久**：在 /admin 改的时间表重启后丢失 → 后续换 Vercel KV / Postgres 解决
- Render 免费档**会休眠**：15 分钟无访问后首次唤醒慢
- 这两点正是"为什么生产要用数据库 + 常驻/不休眠实例"的活教材
