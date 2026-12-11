#!/bin/bash
# 一键回滚脚本（部署在服务器 /opt/en-ai/rollback.sh）
# 用法:
#   bash /opt/en-ai/rollback.sh backend    # 后端回滚到上一个镜像版本
#   bash /opt/en-ai/rollback.sh frontend   # 前端回滚到上一版 dist
set -e
cd /opt/en-ai

case "$1" in
  backend)
    PREV=$(cat backend/.prev_sha 2>/dev/null || true)
    if [ -z "$PREV" ]; then
      echo "❌ 没有可回滚的后端版本（.prev_sha 不存在，需要至少部署过两版）"
      exit 1
    fi
    if ! docker image inspect "en-ai-backend:$PREV" >/dev/null 2>&1; then
      echo "❌ 镜像 en-ai-backend:$PREV 不存在（可能被清理）"
      exit 1
    fi
    CUR=$(cat backend/.current_sha 2>/dev/null || echo unknown)
    docker rm -f en-ai-backend 2>/dev/null || true
    docker run -d --name en-ai-backend --restart=unless-stopped \
      --network host \
      --env-file /opt/en-ai/backend/.env \
      "en-ai-backend:$PREV"
    # 版本链互换（回滚可再回滚 = 重做）
    echo "$PREV" > backend/.current_sha
    echo "$CUR" > backend/.prev_sha
    echo "✅ 后端已回滚: $CUR → $PREV"
    sleep 2
    curl -s http://localhost:4000/api/version || true
    echo
    ;;
  frontend)
    if [ ! -d frontend/dist.prev ]; then
      echo "❌ 没有可回滚的前端版本（dist.prev 不存在）"
      exit 1
    fi
    mv frontend/dist frontend/dist.tmp
    mv frontend/dist.prev frontend/dist
    mv frontend/dist.tmp frontend/dist.prev
    echo "✅ 前端已回滚（刷新页面硬刷新 Cmd+Shift+R 生效）"
    ;;
  *)
    echo "用法: bash rollback.sh backend|frontend"
    exit 1
    ;;
esac
