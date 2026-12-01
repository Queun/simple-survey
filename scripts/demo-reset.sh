#!/usr/bin/env bash
# 重建本地演示库：删除 prisma/dev.db，重新迁移，并写入演示数据（含模拟答卷）。
# 只用于本机演示，不要在学校服务器上运行。
set -euo pipefail
cd "$(dirname "$0")/.."
grep -q '^DATABASE_URL="file:./dev.db"' .env || { echo "DATABASE_URL 不是 file:./dev.db，拒绝重置" >&2; exit 1; }
[ -f prisma/dev.db ] && cp prisma/dev.db "prisma/dev.db.bak-$(date +%Y%m%d%H%M%S)"
rm -f prisma/dev.db prisma/dev.db-journal
touch prisma/dev.db
npx prisma migrate deploy >/dev/null
SEED_SUBMISSIONS=1 npx prisma db seed 2>&1 | grep -v '^$' | grep -v 'seed command\|Running seed\|Loaded Prisma\|Prisma config'
