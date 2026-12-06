# 部署操作实录

本文档记录 2026-12-04 对"每日英语语法"网站的实际部署过程，每一步都是真实执行过的命令，可作为复现手册和学习参考。

## 基本信息

| 项 | 值 |
|----|----|
| 云厂商 | 阿里云 ECS |
| 地域 | 北京 |
| 公网 IP | 60.205.162.152 |
| 系统 | Ubuntu 22.04.5 LTS |
| 配置 | 2 核 2G / 40G 磁盘 |
| 登录方式 | SSH 密钥对 |
| 用户 | root |
| 访问地址 | http://60.205.162.152 |

## 架构总览

```
公网用户
   │
   ▼ http://60.205.162.152:80
┌─────────────────────────────────┐
│ Nginx (:80)                      │  ← 反向代理 + 静态托管
│   /api/*  → localhost:4000       │  ← API 转发给后端
│   /*      → 前端 dist 静态文件    │  ← 页面直接返回
└─────────────────────────────────┘
   │
   ▼ (后端请求)
┌─────────────────────────────────┐
│ Koa 后端 (:4000)                 │  ← Node 进程
│   PM2 守护，崩了自动重启          │  ← 进程管理器
│   读 content/tips/*.md           │  ← 语法内容
│   读 content/schedule.json       │  ← 时间表
└─────────────────────────────────┘
```

关键设计：**前后端共用 80 端口**（Nginx 统一入口），对外只暴露 80/443，后端 4000 端口只对内。这样：
- 不用处理跨域（CORS），因为前端和后端同源
- 更安全，后端端口不直接暴露公网

---

## 第一步：SSH 登录服务器

### 1.1 准备私钥

购买时选了"密钥对"登录，会下载一个 `.pem` 私钥文件。这是登录服务器的"钥匙"。

```bash
# 把私钥放到固定位置（假设原文件在 ~/Downloads/xxx.pem）
cp ~/Downloads/服务器登录.pem ~/.ssh/en-ai-server.pem

# 设置权限为 600（只有自己能读，否则 SSH 会拒绝用）
chmod 600 ~/.ssh/en-ai-server.pem
```

> **为什么权限必须是 600？** SSH 出于安全考虑，如果私钥文件权限太宽（别人能读），会拒绝使用它。这是防止别人偷读你私钥的保护机制。

### 1.2 登录

```bash
ssh -i ~/.ssh/en-ai-server.pem root@60.205.162.152
```

参数解释：
- `-i ~/.ssh/en-ai-server.pem`：指定私钥文件
- `root`：阿里云 Ubuntu 默认用户是 root
- `60.205.162.152`：服务器公网 IP

首次登录会问 `Are you sure you want to continue connecting?`，输入 `yes`。之后这台机器就记住了，不再问。

登录成功后，命令行提示符变成 `root@xxx:~#`，说明你已经在服务器上了。

### 1.3 验证服务器环境

```bash
whoami                          # 应输出 root
cat /etc/os-release | head -4   # 看系统版本，确认是 Ubuntu 22.04
free -h                         # 看内存
df -h /                         # 看磁盘
```

---

## 第二步：安装环境（Node.js + Nginx + pnpm + PM2）

### 2.1 安装 Nginx

```bash
apt-get update                  # 更新软件源索引（先做这个，否则可能装到旧版）
apt-get install -y nginx        # -y 表示自动确认安装
```

> **apt 是什么？** Ubuntu 的包管理器，类似 Mac 的 brew、Node 的 npm。`apt-get install nginx` 就是"装 Nginx"。

验证：
```bash
nginx -v                        # 应输出 nginx/1.18.0
```

### 2.2 安装 Node.js 20

Ubuntu 默认源的 Node 版本太旧，用 NodeSource 脚本装 Node 20：

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -   # 添加 NodeSource 源
apt-get install -y nodejs                                    # 装 Node.js（含 npm）
```

验证：
```bash
node -v                         # v20.20.2
npm -v                          # 10.8.2
```

### 2.3 配置 npm 国内镜像

国内服务器从 npm 官方源拉包慢，换成淘宝镜像：

```bash
npm config set registry https://registry.npmmirror.com
```

### 2.4 安装 pnpm 和 PM2

```bash
npm install -g pnpm pm2         # -g 全局安装，命令行任意位置可用
```

验证：
```bash
pnpm -v                         # 12.x
pm2 -v                          # 7.x
```

### 2.5 踩坑记录：pnpm minimumReleaseAge 策略

服务器装的 pnpm 12 默认开启了 `minimumReleaseAge` 安全策略，会拒绝安装"刚发布不到 N 小时"的包，导致依赖装不全、`tsc not found`。

解决：
```bash
pnpm config set minimumReleaseAge 0    # 关闭这个策略
```

> **教训**：新版工具默认开启的安全策略可能和你的 lockfile 冲突，遇到"装不上"先看报错是不是策略类提示。

---

## 第三步：把代码传到服务器

由于内网 GitLab（`git.n.xiaomi.com`）公网访问不了，服务器无法 `git clone`。采用本地打包传输的方式。

### 3.1 本地打包（在你的 Mac 上执行）

```bash
cd /Users/panchaoheng/study

# 打包，排除 node_modules、dist、.git 等不需要的大文件
tar czf /tmp/en-ai.tar.gz \
  --exclude='en-ai/*/node_modules' \
  --exclude='en-ai/*/dist' \
  --exclude='en-ai/.git' \
  --exclude='en-ai/.mico' \
  --exclude='en-ai/*/.vite' \
  --exclude='*.tsbuildinfo' \
  en-ai
```

> **为什么排除这些？** `node_modules` 和 `dist` 在服务器上会重新生成，传过去是浪费带宽；`.git` 历史很大，部署不需要。

### 3.2 传输到服务器（scp）

```bash
scp -i ~/.ssh/en-ai-server.pem /tmp/en-ai.tar.gz root@60.205.162.152:/tmp/
```

> **scp 是什么？** secure copy，基于 SSH 的文件传输命令。把本地文件传到远程服务器。

### 3.3 服务器上解压

```bash
# 在服务器上执行
mkdir -p /opt/en-ai
tar xzf /tmp/en-ai.tar.gz -C /opt
```

代码现在在 `/opt/en-ai/`，里面有 `backend/` 和 `frontend/` 两个目录。

### 3.4 踩坑记录：macOS 的 ._ 垃圾文件

Mac 打包时会带上 `._*` 开头的 AppleDouble 元数据文件，这些文件被后端当成"语法 Markdown"读取了，导致 `/api/tip` 返回 `._conditionals` 这种垃圾条目。

清理：
```bash
find /opt/en-ai -name '._*' -delete
```

> **教训**：Mac 打包给 Linux 用，记得清理 `._` 文件，或在打包时加 `--exclude='._*'`。

---

## 第四步：部署后端

### 4.1 安装依赖并构建

```bash
cd /opt/en-ai/backend
pnpm install           # 装依赖（生成 node_modules）
pnpm build             # 编译 TypeScript → dist/（产出可运行的 JS）
```

构建后 `dist/` 目录结构：
```
dist/
├─ index.js        ← 编译后的入口
├─ routes.js
└─ lib/
   ├─ tips.js
   └─ schedule.js
```

> **为什么要有 build 步骤？** 服务器不直接跑 TypeScript，必须先编译成 JavaScript。这和 Java 要先 `javac` 编译成 .class 是一个道理。

### 4.2 用 PM2 启动并守护

```bash
pm2 start dist/index.js --name en-ai-backend
```

参数解释：
- `dist/index.js`：要运行的入口文件
- `--name en-ai-server`：给进程起个名字，方便管理

验证进程在运行：
```bash
pm2 status                       # 看到 en-ai-backend 状态 online
```

测试后端响应：
```bash
curl http://localhost:4000/api/schedule
# 应返回 {"enabled":true,"times":["09:00","21:00"]}

curl http://localhost:4000/api/tip?slot=0
# 应返回一条语法 JSON
```

### 4.3 设置 PM2 开机自启

```bash
pm2 save                          # 保存当前进程列表
pm2 startup                       # 让 PM2 随服务器开机启动（会输出一条命令让你执行，照做即可）
```

> **为什么要这步？** 服务器重启后，PM2 会自动把保存过的进程重新拉起，不用人工登录启动。这是"进程守护"的核心价值。

---

## 第五步：部署前端

### 5.1 安装依赖并构建

```bash
cd /opt/en-ai/frontend
pnpm install
pnpm build
```

构建后 `dist/` 目录：
```
dist/
├─ index.html              ← 入口 HTML
└─ assets/
   ├─ index-xxx.css        ← 编译后的样式
   └─ index-xxx.js         ← 编译后的 JS（React 代码打包压缩）
```

> 前端构建产物是**纯静态文件**（HTML/JS/CSS），不需要跑进程，Nginx 直接当文件托管即可。这和后端（要跑 Node 进程）不同。

---

## 第六步：配置 Nginx 反向代理

这是部署的核心步骤。Nginx 做两件事：把 `/api` 转给后端、把 `/` 指向前端静态文件。

### 6.1 创建站点配置

```bash
cat > /etc/nginx/sites-available/en-ai << 'EOF'
server {
    listen 80;                          # 监听 80 端口（HTTP）
    server_name _;                      # 接受所有域名/IP（先用 _ 兜底，配域名后改成域名）

    root /opt/en-ai/frontend/dist;      # 前端静态文件目录
    index index.html;

    # /api 开头的请求，转发给后端 Koa（:4000）
    location /api/ {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # 其他请求（/、/admin 等），返回前端静态文件
    # try_files: 先找文件，找不到就回退到 index.html（SPA 路由用）
    location / {
        try_files $uri $uri/ /index.html;
    }
}
EOF
```

### 6.2 启用站点

```bash
# 建软链接，把站点配置加入启用列表
ln -sf /etc/nginx/sites-available/en-ai /etc/nginx/sites-enabled/en-ai

# 删除默认站点（否则会冲突）
rm -f /etc/nginx/sites-enabled/default
```

### 6.3 测试并重启 Nginx

```bash
nginx -t                            # 测试配置语法是否正确（必须先测）
systemctl restart nginx             # 重启 Nginx 使配置生效
systemctl is-active nginx           # 应输出 active
```

### 6.4 验证 Nginx 代理

```bash
# 测试 API 代理（经 Nginx → 后端）
curl http://localhost/api/schedule
# 应返回 {"enabled":true,"times":["09:00","21:00"]}

# 测试前端首页（Nginx 直接返回静态文件）
curl http://localhost/
# 应返回 <!doctype html>...
```

### Nginx 配置要点解释

| 配置 | 作用 | 为什么这么写 |
|------|------|-------------|
| `listen 80` | 监听 HTTP 默认端口 | 用户访问 `http://IP` 默认走 80 |
| `root .../dist` | 指定前端文件目录 | Nginx 从这里找静态文件返回 |
| `location /api/` | 匹配 /api 开头的请求 | API 请求转给后端 |
| `proxy_pass` | 转发目标 | 转给本机 4000 端口的 Koa |
| `try_files ... /index.html` | SPA 路由回退 | 访问 /admin 时，Nginx 找不到对应文件，回退到 index.html 让前端路由处理 |

---

## 第七步：开放阿里云安全组端口

服务器内部都通了，但外部访问不到——因为阿里云有**安全组**（云防火墙），默认只开 22（SSH），没开 80。

### 7.1 在阿里云控制台操作

1. 登录 https://ecs.console.aliyun.com/
2. 实例列表 → 点 `60.205.162.152`
3. 左侧菜单 → **安全组** → 点安全组 ID → **配置规则**
4. **入方向** → **手动添加**，加两条规则：

| 协议类型 | 端口范围 | 授权对象 | 说明 |
|---------|---------|---------|------|
| TCP | 80 | 0.0.0.0/0 | HTTP 访问 |
| TCP | 443 | 0.0.0.0/0 | HTTPS 访问（以后配证书用） |

5. 保存。规则几十秒内生效，不用重启服务器。

### 7.2 验证公网访问

在本地（你的 Mac）执行：
```bash
curl http://60.205.162.152/api/schedule
# 应返回 {"enabled":true,"times":["09:00","21:00"]}

curl http://60.205.162.152/
# 应返回 <!doctype html>...
```

通了之后，浏览器打开 **http://60.205.162.152** 就能看到网站。

### 7.3 踩坑记录

- **不要改现有规则**：如果已有 22 端口规则，别改成 80，否则 SSH 登不上了。应该**新增**规则。
- **确认是入方向**：外部访问要开"入方向"，出方向默认全开，加了没用。
- **3000 端口不用开**：后端在 4000 且只对内，对外只暴露 80/443。

---

## 关键概念对照表

| 概念 | 在这次部署中的体现 | 作用 |
|------|-------------------|------|
| SSH | `ssh -i 密钥 root@IP` | 远程登录服务器操作 |
| apt | `apt-get install nginx` | Ubuntu 装软件 |
| scp | `scp 文件 root@IP:/tmp/` | 本地文件传到服务器 |
| tar | `tar czf/xzf` | 打包/解压 |
| 构建产物 | `pnpm build` 产出 dist/ | 源码→可运行产物 |
| 进程守护 | PM2 启动 + `pm2 save` | 进程崩了自动重启、开机自启 |
| 反向代理 | Nginx `proxy_pass` | 把请求转给后端 |
| 静态托管 | Nginx `root .../dist` | 直接返回前端文件 |
| 安全组/云防火墙 | 阿里云控制台开 80 端口 | 控制公网能访问哪些端口 |
| 同源无跨域 | 前后端共用 80 端口 | Nginx 统一入口，不用处理 CORS |

---

## 服务器上的关键文件位置

| 文件/目录 | 路径 | 作用 |
|----------|------|------|
| 项目代码 | `/opt/en-ai/` | backend + frontend |
| 后端入口 | `/opt/en-ai/backend/dist/index.js` | PM2 跑的就是这个 |
| 前端静态文件 | `/opt/en-ai/frontend/dist/` | Nginx 托管 |
| 语法内容 | `/opt/en-ai/backend/content/tips/*.md` | 语法条目 |
| 时间表 | `/opt/en-ai/backend/content/schedule.json` | 推送时间配置 |
| Nginx 站点配置 | `/etc/nginx/sites-available/en-ai` | 反向代理规则 |
| PM2 进程列表 | `~/.pm2/dump.pm2` | 保存的进程（开机自启用） |
| PM2 日志 | `~/.pm2/logs/en-ai-backend-out.log` | 后端输出日志 |
| PM2 错误日志 | `~/.pm2/logs/en-ai-backend-error.log` | 后端报错日志 |

---

## 常用运维命令（服务器上执行）

```bash
# 查看 PM2 进程状态
pm2 status

# 查看后端日志（实时）
pm2 logs en-ai-backend

# 重启后端
pm2 restart en-ai-backend

# 停止后端
pm2 stop en-ai-backend

# 重启 Nginx
systemctl restart nginx

# 查看哪个端口被谁占用
ss -tlnp | grep :80

# 查看 Nginx 配置语法是否正确
nginx -t
```

---

## 后续：更新代码到服务器

本地改完代码后，重新部署的流程：

```bash
# 1. 本地重新打包（在你的 Mac 上）
cd /Users/panchaoheng/study
tar czf /tmp/en-ai.tar.gz \
  --exclude='en-ai/*/node_modules' \
  --exclude='en-ai/*/dist' \
  --exclude='en-ai/.git' \
  --exclude='en-ai/.mico' \
  --exclude='en-ai/*/.vite' \
  --exclude='._*' \
  --exclude='*.tsbuildinfo' \
  en-ai

# 2. 传到服务器
scp -i ~/.ssh/en-ai-server.pem /tmp/en-ai.tar.gz root@60.205.162.152:/tmp/

# 3. 登录服务器
ssh -i ~/.ssh/en-ai-server.pem root@60.205.162.152

# 4. 解压覆盖（在服务器上）
cd /opt
tar xzf /tmp/en-ai.tar.gz -C /opt
find /opt/en-ai -name '._*' -delete    # 清理 Mac 垃圾文件

# 5. 重新构建后端
cd /opt/en-ai/backend
pnpm install && pnpm build
pm2 restart en-ai-backend

# 6. 重新构建前端
cd /opt/en-ai/frontend
pnpm install && pnpm build

# 7. Nginx 不用重启（它直接读 dist 目录，文件变了就生效）
```

> 如果只改了内容（Markdown），不用 build，重启后端即可（后端有缓存，重启清缓存）：
> ```bash
> pm2 restart en-ai-backend
> ```

---

## 自动部署（GitHub Actions CI/CD）

手动 scp 部署每次改代码都要重复传输+构建，很繁琐。配置 GitHub Actions 后，**push 到 main 分支即自动部署**，无需手动操作。

### 架构

```
本地改代码
  │ git push github main
  ▼
GitHub 仓库
  │ 触发 Actions（在 GitHub 境外服务器跑）
  ├─ checkout 代码
  ├─ npm install + 构建后端 (npx tsc)
  ├─ npm install + 构建前端 (npx vite build)
  │
  ▼ rsync 推送构建产物
阿里云服务器 60.205.162.152
  ├─ backend/dist/   ← 新后端代码
  ├─ content/tips/   ← 新语法内容（不碰 schedule.json）
  ├─ frontend/dist/  ← 新前端
  └─ pm2 restart en-ai-backend  ← 重启后端
```

关键设计：**构建在 GitHub Actions 跑（境外，网络好），只把构建产物 rsync 到服务器**。服务器不用连 GitHub，绕开了国内服务器访问 GitHub 不稳的问题。

### 为什么不用"服务器 git pull"

最初尝试让服务器从 GitHub `git clone` 拉代码，但国内服务器访问 GitHub 时 TLS 连接被中断（`GnuTLS recv error (-110)`），不稳定。所以改用"GitHub 主动 rsync 推送"方案——服务器 SSH 端口（22）对 GitHub Actions 开放，方向反过来就稳了。

> 同样原因，也不用 Gitee webhook + 服务器 pull 方案（虽然 Gitee 国内访问稳，但 GitHub Actions 方案已跑通且更现代）。

### 配置文件：`.github/workflows/deploy.yml`

触发条件：push 到 main 分支。步骤：checkout → 装 Node 20 → npm 构建后端 → npm 构建前端 → rsync 推送 + ssh 重启。

### GitHub Secrets（必须配置）

在仓库 Settings → Secrets and variables → Actions 加两个：

| Secret 名 | 值 | 作用 |
|-----------|----|----|
| `SSH_PRIVATE_KEY` | 服务器私钥 `.pem` 的完整内容（含 BEGIN/END 行） | Actions 用它 SSH 登录服务器 |
| `SERVER_IP` | `60.205.162.152` | 服务器地址 |

### 触发方式

- push 到 main 分支自动触发
- 也可在 GitHub 仓库 Actions 页面手动 re-run

### 同步策略（重要）

| 目录 | 同步方式 | 说明 |
|------|---------|------|
| `backend/dist/` | 全量（`--delete`） | 后端构建产物，旧文件会删 |
| `content/tips/` | 增量 | 只同步语法内容，**不碰 `schedule.json`**，保留服务器上 /admin 改的时间配置 |
| `frontend/dist/` | 全量（`--delete`） | 前端构建产物 |

### 踩坑记录：pnpm 在 GitHub Actions 构建失败

最初 workflow 用 pnpm 12 构建，backend `pnpm install` 因 `minimumReleaseAge` 策略失败。改用 `npm install` + `npx tsc` 解决。教训：CI 环境用最通用的工具（npm）最稳，避免新版工具的策略差异。

### 验证

改一行前端代码（如首页加标记）→ `git push github main` → 约 1-2 分钟后访问网站，内容自动更新。可在 GitHub Actions 页面看实时日志。

### 注意事项

- **后端依赖变了**：rsync 只推 dist，服务器 node_modules 不变。新增依赖需手动 ssh 到服务器 `cd /opt/en-ai/backend && pnpm install`。
- **只改了语法内容**（Markdown）：会自动同步 tips + pm2 restart，无需手动。
- **GitHub Actions 免费额度**：公开仓库无限，私有仓库每月 2000 分钟。
- **以后日常更新流程**：本地改代码 → `git push github main` → 等 1-2 分钟 → 网站自动更新。不用再 scp。

---

## 架构升级：服务端定时推送 + MySQL 持久化

最初 MVP 的定时器在前端（浏览器 `setTimeout`），缺点是用户必须开着页面才弹、没有推送记录、无法回溯。本次升级把定时逻辑搬到服务端，并用 MySQL 持久化推送记录。

### 架构变化

```
升级前（客户端定时）              升级后（服务端定时 + MySQL）
─────────────────              ──────────────────────────
前端 usePushScheduler            服务端 node-cron（每分钟检查）
  └─ 浏览器到点弹窗               └─ 到点算语法 + 写 push_records 表
无记录                            MySQL 存推送记录（可回溯）
前端 /api/tip 取语法              前端 /api/today 取今日推送、/api/push-records 回溯
```

### 第一步：服务器装 MySQL 8

```bash
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y mysql-server
mysql --version        # mysql 8.0.46
systemctl is-active mysql   # active
```

### 第二步：建库、建用户、建表

```bash
sudo mysql <<'SQL'
CREATE DATABASE en_grammar CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'en_ai'@'localhost' IDENTIFIED BY '你的密码';
GRANT ALL PRIVILEGES ON en_grammar.* TO 'en_ai'@'localhost';
FLUSH PRIVILEGES;
USE en_grammar;
CREATE TABLE push_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tip_id VARCHAR(100) NOT NULL,
  tip_title VARCHAR(200) NOT NULL,
  push_date DATE NOT NULL,
  push_slot INT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_date_slot (push_date, push_slot)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE schedule (
  id INT AUTO_INCREMENT PRIMARY KEY,
  enabled TINYINT(1) DEFAULT 1,
  times VARCHAR(200) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO schedule (enabled, times) VALUES (1, '09:00,21:00');
SQL
```

要点：
- 建专用用户 `en_ai`（不用 root 连库，最小权限原则）
- `UNIQUE KEY uk_date_slot` + `INSERT IGNORE`：同一天同槽位只记一条，防重复
- `schedule` 表从原 `schedule.json` 迁移过来

### 第三步：后端代码改动

新增/修改的文件：

| 文件 | 作用 |
|------|------|
| `src/lib/db.ts`（新） | MySQL 连接池（`mysql2/promise`），配置从环境变量读，`dateStrings:true` 避免 DATE 转 Date 对象的时区偏移 |
| `src/lib/cron.ts`（新） | `node-cron` 每分钟跑 `checkAndPush`：读 schedule → 当前 HH:MM 是否命中 → 命中则算语法 + `INSERT IGNORE` 写记录 |
| `src/lib/schedule.ts`（改） | 从 JSON 文件改为 MySQL 读写 |
| `src/routes.ts`（改） | schedule 路由改 async；新增 `GET /api/today`、`GET /api/push-records` |
| `src/index.ts`（改） | 启动时调 `startCron()`；顶部 `import "dotenv/config"` 读 .env |

新接口：

| 接口 | 作用 |
|------|------|
| `GET /api/today` | 今天已推送的记录（前端展示） |
| `GET /api/push-records?limit=20` | 历史回溯（按日期倒序，最多 100） |

### 第四步：.env 配置（数据库连接，不入 git）

服务器 `/opt/en-ai/backend/.env`：
```
DB_HOST=localhost
DB_PORT=3306
DB_USER=en_ai
DB_PASSWORD=你的密码
DB_NAME=en_grammar
```
代码用 `dotenv` 读这个文件。`.env` 在 `.gitignore` 里，不入库、不被 rsync 覆盖。

### 第五步：前端改动

- 删除 `usePushScheduler.ts`、`PushToast.tsx`（不再客户端定时）
- 首页改查 `/api/today`，每 30 秒轮询（服务端 cron 写入新记录后，前端轮询拿到就更新）
- 新增 `/history` 页：查 `/api/push-records` 展示历史回溯

### 第六步：CI/CD 更新

`deploy.yml` 的 Deploy 步骤新增：
- rsync `backend/package.json` 到服务器（依赖变了要同步）
- ssh 执行 `cd /opt/en-ai/backend && rm -rf node_modules && npm install --omit=dev`（装新依赖 mysql2/node-cron/dotenv）

> 关键：要先 `rm -rf node_modules`，否则旧的 pnpm 结构残留会和 npm install 冲突。

### 踩坑记录

1. **GitHub Actions 后端构建失败（pnpm 策略）**：pnpm 12 的 `minimumReleaseAge` 拒绝装新发布的包。改用 `npm install` + `npx tsc` 解决。
2. **CI/CD Deploy 失败（node_modules 冲突）**：服务器原 node_modules 是 pnpm 装的（符号链接结构），`npm install` 在上面跑会出错。解决：装之前 `rm -rf node_modules`。
3. **push_date 显示成 UTC 时间戳**：mysql2 默认把 DATE 转 JS Date 对象（UTC），导致 `2026-12-06` 变成 `2026-12-05T16:00:00.000Z`。解决：连接池加 `dateStrings: true`，DATE 读成字符串。
4. **todayStr 跨天风险**：原来用 `toISOString().slice(0,10)`（UTC），凌晨会差一天。改成用本地时区的 `getFullYear/getMonth/getDate` 拼接。
5. **时区**：确认服务器时区是 `Asia/Shanghai (CST +0800)`，cron 的 `new Date().getHours()` 取的是北京时间，和 schedule 的 "09:00" 对齐。

### 验证结果

- cron 启动：`pm2 logs` 显示 `✅ 定时任务已启动（每分钟检查是否到推送时间）`
- 触发写记录：设 23:36 为推送时间，到点日志 `[cron] 已记录推送: 2026-12-06 第1条 现在完成时`
- MySQL 记录：`SELECT * FROM push_records` 有对应行
- `/api/today` 返回当天记录，`push_date` 为 "2026-12-06"（字符串）
- `/api/push-records` 返回历史，可回溯
- CI/CD：push 后自动构建 + rsync + 服务器装依赖 + pm2 restart，全流程 success

### 关键概念（本次新增）

| 概念 | 落在哪 |
|------|--------|
| 服务端定时任务 | node-cron 每分钟检查 |
| 关系型数据库 | MySQL 8，独立服务进程 |
| 连接池 | mysql2 createPool，复用连接 |
| 数据与代码分离 | 数据在 MySQL，CI/CD 部署代码不碰数据 |
| 推送记录回溯 | push_records 表 + /api/push-records 查询 |
| 防重复写入 | UNIQUE KEY + INSERT IGNORE |
| 环境变量管理密钥 | .env + dotenv，密码不入库 |

---

## 部署时间线（实际执行顺序）

1. ✅ SSH 登录服务器，确认 Ubuntu 22.04、2G 内存
2. ✅ 安装 Nginx 1.18
3. ✅ 安装 Node.js 20 + npm（NodeSource 源）
4. ✅ 配置 npm 国内镜像（npmmirror.com）
5. ✅ 全局安装 pnpm 12 + PM2 7
6. ✅ 关闭 pnpm minimumReleaseAge 策略（解决依赖装不全）
7. ✅ 本地打包代码（排除大文件）
8. ✅ scp 传输到服务器
9. ✅ 解压到 /opt/en-ai/
10. ✅ 后端：pnpm install + pnpm build
11. ✅ 后端：PM2 启动，状态 online
12. ✅ 前端：pnpm install + pnpm build，产出 dist
13. ✅ 配置 Nginx 反向代理（/api→后端，/→前端）
14. ✅ Nginx 测试 + 重启
15. ✅ 清理 macOS ._ 垃圾文件（解决 tip 返回错误数据）
16. ✅ PM2 save（保存进程列表，开机自启）
17. ✅ 阿里云安全组开放 80、443 端口
18. ✅ 公网访问验证通过：http://60.205.162.152

### 自动部署配置（CI/CD）

19. ✅ 仓库推送到 GitHub（panStart/en-ai，改 Public）
20. ✅ 配置 GitHub Secrets：SSH_PRIVATE_KEY、SERVER_IP
21. ✅ 编写 `.github/workflows/deploy.yml`（首次用 pnpm 构建失败）
22. ✅ workflow 改用 npm 构建，所有步骤成功
23. ✅ 验证：push 后 GitHub Actions 自动构建 → rsync 推送 → 服务器自动更新

### 架构升级：服务端定时 + MySQL（2026-12-06）

24. ✅ 服务器安装 MySQL 8.0.46
25. ✅ 建库 en_grammar + 建用户 en_ai + 建 push_records/schedule 表
26. ✅ 后端加 mysql2 连接池 + node-cron 定时任务（每分钟检查推送）
27. ✅ schedule 从 JSON 迁到 MySQL；新增 /api/today、/api/push-records 接口
28. ✅ 前端删客户端定时，改查 /api/today 轮询 + 新增 /history 回溯页
29. ✅ 服务器配 .env（DB 连接，dotenv 读取）
30. ✅ CI/CD 更新：部署时 rsync package.json + ssh npm install（删旧 node_modules）
31. ✅ 修 dateStrings 时区偏移 + todayStr 本地时间
32. ✅ 验证：cron 到点写记录、MySQL 存储、回溯查询、CI/CD 全流程 success

---

*文档生成时间：2026-12-04*
*更新时间：2026-12-06（补充服务端定时 + MySQL 架构升级章节）*
*部署执行者：潘超恒的 CLAUDE*
