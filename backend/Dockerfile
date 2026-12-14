# 后端镜像：CI 已编译好 dist，镜像只负责打包运行时
# 构建: docker build --build-arg GIT_SHA=<commit> -t en-ai-backend:<sha> .
FROM node:20-alpine

# 时区：容器默认 UTC，业务时间已代码层显式 +8（time.ts），这里再兜底对齐系统时间
RUN apk add --no-cache tzdata
ENV TZ=Asia/Shanghai

WORKDIR /app

# 先装依赖（利用层缓存：package.json 不变就不重装）
COPY package.json ./
RUN npm install --omit=dev

# 运行时需要的两样：编译产物 + 语法内容
COPY dist ./dist
COPY content ./content

# 版本号（灰度/回滚核对，/api/version 读它）
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA

# 非 root 运行（安全）
RUN addgroup -S app && adduser -S app -G app && chown -R app:app /app
USER app

EXPOSE 4000
CMD ["node", "dist/index.js"]
