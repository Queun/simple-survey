# 学校匿名评教系统

## 本地启动

在项目根目录使用 Node.js 24。首次启动时复制配置，用 `openssl rand -hex 32` 生成随机值并填入 `.env` 的 `JWT_SECRET`。默认数据库为 `prisma/dev.db`。第二版使用独立的新库。已有第一版数据时，请按下方迁移步骤操作。

```sh
cp .env.example .env
# 填好 JWT_SECRET 后，在全新工作目录执行
npm ci
npx prisma generate
touch prisma/dev.db
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

打开 <http://localhost:3000>。

本机演示可以用 `npm run demo:reset` 一键重建演示库：会先备份当前的 `prisma/dev.db`，再写入两所学校、24 位老师和约 600 份模拟答卷。

正式环境不要用种子脚本。空库迁移后运行 `ADMIN_USERNAME=admin ADMIN_PASSWORD='至少10位' npm run init-admin`，只会创建一个管理员账号，学科、学校和调研期由管理员登录后台后添加。演示账号、密码和学生问卷链接由种子脚本打印。种子脚本只初始化空库。学生问卷目前维护中。

## 从第一版迁移

1. 在旧电脑上停止第一版服务，用 SQLite 备份命令生成一致的副本，例如 `sqlite3 "/旧系统/dev.db" ".backup '/备份目录/v1-backup.db'"`。保留原库，把备份副本复制到新电脑。
2. 在新版项目配置 `.env`，将 `DATABASE_URL` 指向专用的新空库，例如 `file:./imported.db`（位于 `prisma/` 下）。用 Node.js 24 安装依赖并生成客户端。导入会带入原账号，这条流程跳过演示种子和管理员初始化。

   ```sh
   npm ci
   npx prisma generate
   touch prisma/imported.db
   npx prisma migrate deploy
   npm run import-v1 -- --from "/备份目录/v1-backup.db"
   ```

3. 核对命令输出。`imported` 是各表导入数，`skipped` 列出跳过的无效答案数和原因。`verification.papers` 按调研期和学校对比答卷份数，`verification.subjects` 对比同一范围各学科有效答案的数量和原始均分（按题目选项的原分值）。确认 `verification.ok` 为 `true`，再用旧账号密码登录核对。核对失败会回滚并以非零状态退出。历史答卷可按年级、学科、班级和题目查看，老师维度只统计记录了任课老师的答案。

## 检查

```sh
npm run lint
npm test
npm run build
```

测试自动创建和清理独立的临时 SQLite 库。
