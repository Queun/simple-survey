// 正式环境初始化：只创建一个管理员账号，不写任何演示数据。
// 用法：ADMIN_USERNAME=admin ADMIN_PASSWORD='至少 10 位' npm run init-admin
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const db = new PrismaClient()
async function main() {
  const username = process.env.ADMIN_USERNAME?.trim()
  const password = process.env.ADMIN_PASSWORD ?? ''
  if (!username || password.length < 10) throw new Error('请设置 ADMIN_USERNAME，以及至少 10 位的 ADMIN_PASSWORD')
  if (await db.user.count()) throw new Error('数据库里已经有账号，初始化只能在空库上运行')
  await db.user.create({ data: { username, role: 'ADMIN', password: await bcrypt.hash(password, 10) } })
  console.log(`已创建管理员 ${username}。学科、学校、调研期请登录后台添加。`)
}
main().catch(error => { console.error(error.message); process.exitCode = 1 }).finally(() => db.$disconnect())
