# 部署文档

> 本文档记录英语角项目的完整部署过程，从服务器购买到线上运行。
> 服务端架构详见 SERVER.md。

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
┌─────────────────────────────────────┐
│ Nginx (:80)                         │  ← 反向代理 + 静态托管
│   /api/*  → localhost:4000          │  ← API 转发给后端
│   /*      → 前端 dist 静态文件       │  ← 页面直接返回
└─────────────────────────────────────┘
   │
   ▼
┌─────────────────────────────────────┐
│ Koa 后端 (:4000)                    │  ← Node 进程
│   PM2 守护                           │  ← 进程管理器
│   ├─ MySQL 连接池                    │
│   ├─ node-cron 定时推送              │
│   └─ JWT 鉴权                        │
└─────────────────────────────────────┘
   │
   ▼
┌─────────────────────────────────────┐
│ MySQL 8 (:3306)                     │  ← 独立数据库服务
│   en_grammar 库                     │
│   6 张表                            │
└─────────────────────────────────────┘
```

关键设计：**前后端共用 80 端口**（Nginx 统一入口），对外只暴露 80/443，后端 4000 端口只对内。同源无跨域问题。

## 第一步：购买服务器 + SSH 登录

### 购买
- 阿里云 ECS，北京地域，Ubuntu 22.04 LTS，2核2G
- 登录方式选"密钥对"，下载 .pem 私钥文件

### SSH 登录
```bash
chmod 600 ~/.ssh/en-ai-server.pem
ssh -i ~/.ssh/en-ai-server.pem root@60.205.162.152
```

首次登录输入 yes 接受 host key。

## 第二步：安装环境

### Nginx
```bash
apt-get update
apt-get install -y nginx
nginx -v  # 1.18.0
```

### Node.js 20（NodeSource 源）
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt-get install -y nodejs
node -v  # v20.x
```

### pnpm + PM2
```bash
npm config set registry https://registry.npmmirror.com  # 国内镜像
npm install -g pnpm pm2
```

### MySQL 8
```bash
DEBIAN_FRONTEND=noninteractive apt-get install -y mysql-server
mysql --version  # 8.0.46
systemctl is-active mysql  # active
```

### rsync（CI/CD 用）
```bash
apt-get install -y rsync
```

## 第三步：配置 MySQL

### 建库建用户
```bash
sudo mysql <<'SQL'
CREATE DATABASE en_grammar CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'en_ai'@'localhost' IDENTIFIED BY '你的密码';
GRANT ALL PRIVILEGES ON en_grammar.* TO 'en_ai'@'localhost';
FLUSH PRIVILEGES;
SQL
```

### 建表
详见 SERVER.md 的"建表 SQL"部分。

### 设置时区
```bash
timedatectl set-timezone Asia/Shanghai
```

## 第四步：部署代码

### 方式一：GitHub Actions 自动部署（推荐，当前使用）

push 到 GitHub main 分支 → Actions 自动构建 → rsync 推送到服务器。

配置文件：`.github/workflows/deploy.yml`

**GitHub Secrets**（Settings → Secrets → Actions）：
| Secret | 值 |
|--------|----|
| SSH_PRIVATE_KEY | 服务器 .pem 私钥完整内容 |
| SERVER_IP | 60.205.162.152 |

**Deploy 流程**：
1. checkout 代码
2. npm install + 构建后端（tsc）
3. npm install + 构建前端（vite build）
4. rsync backend/dist/ → /opt/en-ai/backend/dist/
5. rsync backend/package.json → /opt/en-ai/backend/
6. rsync backend/content/tips/ → /opt/en-ai/backend/content/tips/
7. rsync frontend/dist/ → /opt/en-ai/frontend/dist/
8. ssh: cd /opt/en-ai/backend && rm -rf node_modules && npm install --omit=dev
9. ssh: pm2 restart en-ai-backend

**踩坑**：
- pnpm 12 的 minimumReleaseAge 策略导致依赖装不全 → CI 用 npm 代替 pnpm
- 服务器旧 node_modules 是 pnpm 装的 → 装前 `rm -rf node_modules` 避免 npm/pnpm 结构冲突

### 方式二：手动 scp（备用）

```bash
# 本地打包
cd /Users/panchaoheng/study
tar czf /tmp/en-ai.tar.gz --exclude='en-ai/*/node_modules' --exclude='en-ai/*/dist' \
  --exclude='en-ai/.git' --exclude='._*' --exclude='*.tsbuildinfo' en-ai

# 传输
scp -i ~/.ssh/en-ai-server.pem /tmp/en-ai.tar.gz root@60.205.162.152:/tmp/

# 服务器解压
ssh -i ~/.ssh/en-ai-server.pem root@60.205.162.152
cd /opt && tar xzf /tmp/en-ai.tar.gz && find /opt/en-ai -name '._*' -delete

# 构建后端
cd /opt/en-ai/backend && pnpm install && pnpm build
# 构建前端
cd /opt/en-ai/frontend && pnpm install && pnpm build
# 重启
pm2 restart en-ai-backend
```

### 服务器 .env 配置
```bash
cat > /opt/en-ai/backend/.env <<'EOF'
PORT=4000
CORS_ORIGIN=*
DB_HOST=localhost
DB_PORT=3306
DB_USER=en_ai
DB_PASSWORD=你的密码
DB_NAME=en_grammar
JWT_SECRET=你的JWT密钥
EOF
```

## 第五步：PM2 进程守护

```bash
cd /opt/en-ai/backend
pm2 start dist/index.js --name en-ai-backend
pm2 save          # 保存进程列表
pm2 startup       # 开机自启（按提示执行返回的命令）
```

验证：
```bash
pm2 status        # en-ai-backend 状态 online
pm2 logs en-ai-backend --lines 5  # 看到"后端服务已启动"和"定时任务已启动"
```

## 第六步：配置 Nginx

```bash
cat > /etc/nginx/sites-available/en-ai <<'EOF'
server {
    listen 80;
    server_name _;

    root /opt/en-ai/frontend/dist;
    index index.html;

    location /api/ {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
EOF

ln -sf /etc/nginx/sites-available/en-ai /etc/nginx/sites-enabled/en-ai
rm -f /etc/nginx/sites-enabled/default
nginx -t                  # 测试配置
systemctl restart nginx   # 重启生效
```

Nginx 开机自启：
```bash
systemctl enable nginx
```

## 第七步：开放安全组端口

阿里云控制台 → ECS → 实例 → 安全组 → 入方向 → 添加规则：

| 协议 | 端口 | 授权对象 |
|------|------|---------|
| TCP | 80 | 0.0.0.0/0 |
| TCP | 443 | 0.0.0.0/0 |

注意：22（SSH）默认已开，不要改现有规则。

## 服务器关键文件位置

| 文件/目录 | 路径 |
|----------|------|
| 项目代码 | /opt/en-ai/ |
| 后端入口 | /opt/en-ai/backend/dist/index.js |
| 后端 .env | /opt/en-ai/backend/.env |
| 语法内容 | /opt/en-ai/backend/content/tips/*.md |
| 前端静态 | /opt/en-ai/frontend/dist/ |
| 前端上一版 | /opt/en-ai/frontend/dist.prev（回滚用） |
| Nginx 配置 | /etc/nginx/sites-available/en-ai |
| 后端容器 | docker（容器名 en-ai-backend，PM2 已退役） |
| 版本标记 | /opt/en-ai/backend/.current_sha / .prev_sha |
| 回滚脚本 | /opt/en-ai/rollback.sh |
| MySQL 配置 | /etc/mysql/mysql.conf.d/ |

## Docker 容器化（方案 F）

### 分工：什么进容器、什么留系统

| 组件 | 部署方式 | 原因 |
|---|---|---|
| 后端 Node | **Docker 容器**（en-ai-backend） | 环境一致性、版本镜像化、秒级回滚 |
| MySQL | 系统级（apt） | **数据安全**：迁移容器有丢数据风险，2C2G 也没必要双份内存 |
| Redis | 系统级（apt） | 同上 |
| 前端 | 静态文件（Nginx） | 本来就是静态资源，容器多此一举 |
| Nginx | 系统级 | 需要绑 80/443 和证书 |

### 镜像构建（backend/Dockerfile）

```dockerfile
FROM node:20-alpine          # 5MB 基础镜像
COPY package.json ./         # 先装依赖（层缓存）
RUN npm install --omit=dev
COPY dist ./dist             # CI 已编译好的产物
COPY content ./content       # 语法 Markdown
ARG GIT_SHA=dev              # 版本号注入
CMD ["node", "dist/index.js"]
```

**要点**：镜像里不编译（tsc 在 GitHub Actions 的 CI 里跑完），镜像只打包运行时——构建快、镜像小。

### 本地一键起整套（docker-compose.yml）

```bash
cd backend
docker compose up -d    # MySQL + Redis + 后端 三件套
# 首次启动自动执行 docker-init/01-schema.sql 建全部表
```

### 生产容器运行参数

```bash
docker run -d --name en-ai-backend --restart=unless-stopped \
  --network host \              # host 网络：localhost 直连宿主机 MySQL/Redis
  --env-file /opt/en-ai/backend/.env \
  en-ai-backend:<commit-sha>
```

- `--restart=unless-stopped`：容器崩溃自动拉起（替代 PM2 的守护角色）
- `--network host`：容器共享宿主机网络，`.env` 里 `DB_HOST=localhost` 不用改，Nginx 反代 `localhost:4000` 不用改
- `GIT_SHA` 打进镜像，`GET /api/version` 可核对线上跑的是哪个提交

## 灰度/回滚（方案 L）

### 部署时自动留后路

CI 每次部署前（deploy.yml）：

```
前端: dist → dist.prev（保留上一版静态文件）
后端: .current_sha → .prev_sha（记录上一版镜像 tag）
镜像: docker build -t en-ai-backend:<sha>（每个 commit 的镜像都留着）
```

### 查版本（部署后核对）

```bash
curl http://localhost:4000/api/version
# {"version":"92d9e3e...","startedAt":"...","uptimeSeconds":3600}
```

### 一键回滚

```bash
bash /opt/en-ai/rollback.sh backend    # 后端回到上一个镜像
bash /opt/en-ai/rollback.sh frontend   # 前端回到上一版 dist
```

原理：**版本链互换**——回滚后 prev/current 对调，所以"回滚"本身也可以再回滚（相当于重做）。

### 回滚能力矩阵

| 场景 | 命令 | 生效时间 |
|---|---|---|
| 新版后端有 bug | `rollback.sh backend` | 秒级（换容器） |
| 新版前端有 bug | `rollback.sh frontend` | 即时（Nginx 读文件） |
| 回滚错了想回去 | 再执行一次同命令 | 版本链已对调 |
| 要回滚 2 版以前 | 需手动 `docker run en-ai-backend:<更早的sha>` | 镜像 tag 都在 |

### PM2 → Docker 的角色对照

| 能力 | PM2（旧） | Docker（新） |
|---|---|---|
| 崩溃重启 | pm2 restart | `--restart=unless-stopped` |
| 开机自启 | pm2 save + startup | systemd docker.service（默认） |
| 日志 | out.log / error.log | `docker logs en-ai-backend` |
| 版本化 | 无（只有文件） | **镜像 = 版本**，tag 即 commit |
| 回滚 | 无 | 秒级换镜像 |

## 日常运维

### 更新代码（自动）
```bash
git push github main
# GitHub Actions 自动部署，等 1-2 分钟
```

### 更新代码（手动）
```bash
# 传代码 → 构建 → 重启
cd /opt/en-ai/backend && pnpm build && pm2 restart en-ai-backend
cd /opt/en-ai/frontend && pnpm build  # 前端 Nginx 自动读新 dist
```

### 只改了语法内容（Markdown）
```bash
pm2 restart en-ai-backend  # 后端有缓存，重启清缓存
```

### 重置数据库
```bash
mysql -u en_ai -p en_grammar
TRUNCATE TABLE tip_reviews;
TRUNCATE TABLE learn_progress;
TRUNCATE TABLE daily_stats;
TRUNCATE TABLE push_records;
# users 和 schedule 保留
```

### 查看学习数据
```bash
mysql -u en_ai -p en_grammar -e "SELECT * FROM daily_stats;"
mysql -u en_ai -p en_grammar -e "SELECT * FROM tip_reviews ORDER BY id DESC LIMIT 10;"
```

## 踩坑记录

| 问题 | 原因 | 解决 |
|------|------|------|
| 国内服务器连 GitHub clone 失败 | TLS 连接中断 | 用 GitHub Actions + rsync 代替服务器 clone |
| pnpm minimumReleaseAge 拒绝安装 | pnpm 12 安全策略 | CI 用 npm；服务器 `pnpm config set minimumReleaseAge 0` |
| npm install 在旧 pnpm node_modules 上失败 | 结构冲突 | 装前 `rm -rf node_modules` |
| DATE 字段返回 UTC 时间戳 | mysql2 默认转 Date 对象 | 连接池加 `dateStrings: true` |
| todayStr 跨天偏移 | toISOString 返回 UTC | 改用本地时区拼日期 |
| macOS ._ 文件混入 | tar 打包含 AppleDouble | 打包加 `--exclude='._*'` |
| 进度条到第5条不满 | 公式用 idx/length | 改为 (idx+1)/length |

## 已知限制

- HTTP only（无 HTTPS，需域名+备案后配 certbot）
- Render 免费档文件系统不持久（已改用自己的 ECS，不限制）
- schedule 改时间后 cron 即时生效（每分钟检查）
