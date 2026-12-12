// 给操作手册截图。用演示库的副本运行，脚本会提交一份学生问卷，不要对着正式库跑。
//   cp prisma/dev.db prisma/manual.db
//   DATABASE_URL=file:./manual.db npx next dev -p 3200
//   node scripts/manual/shoot.mjs [只跑的步骤前缀，逗号分隔]
// 需要本机安装 Google Chrome。截图输出到 .manual-shots/（不提交）。
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
const BASE = 'http://localhost:3200'
const OUT = path.resolve('.manual-shots')
const ONLY = process.argv[2] ? process.argv[2].split(',') : null
fs.mkdirSync(OUT, { recursive: true })
const PW = 'SchoolDemo2026'
const fails = []
const DESK = { width: 1200, height: 780 }
const hide = "document.addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent='nextjs-portal{display:none!important}';document.head.appendChild(st)})"

async function shot(page, name, opts = {}) {
  await page.waitForTimeout(opts.wait ?? 700)
  await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: opts.full ?? false })
  console.log('ok', name)
}
// 找到包含 text 的卡片（向上找到宽度 >= minW 且有背景色的祖先），只截这一块
async function card(page, name, text, minW = 300, opts = {}) {
  await page.waitForTimeout(opts.wait ?? 700)
  const ok = await page.evaluate(([text, minW, minH]) => {
    document.querySelectorAll('[data-shot]').forEach(e => e.removeAttribute('data-shot'))
    const all = [...document.querySelectorAll('body *')].filter(e => e.offsetParent !== null && e.textContent.includes(text))
    let el = all[all.length - 1]
    while (el && el !== document.body) {
      const cs = getComputedStyle(el)
      const bg = cs.backgroundColor
      if (el.offsetWidth >= minW && el.offsetHeight >= minH && bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') break
      el = el.parentElement
    }
    if (!el || el === document.body) return false
    el.setAttribute('data-shot', '1'); return true
  }, [text, minW, opts.minH ?? 0])
  if (!ok) throw new Error('card not found: ' + text)
  await page.locator('[data-shot]').screenshot({ path: path.join(OUT, name + '.png') })
  console.log('ok', name)
}
async function step(name, fn) {
  if (ONLY && !ONLY.some(p => name.startsWith(p))) return
  try { await fn() } catch (e) { fails.push(name); console.log('FAIL', name, e.message.split('\n')[0]) }
}

await (async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  const ctxOf = async o => { const c = await b.newContext(o); await c.addInitScript(hide); return c }
  const desk = (vp = DESK) => ({ viewport: vp, deviceScaleFactor: 2, locale: 'zh-CN' })
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, locale: 'zh-CN', isMobile: true, hasTouch: true }
  async function login(user, vp) {
    const ctx = await ctxOf(desk(vp)); const page = await ctx.newPage()
    await page.goto(BASE + '/login')
    await page.fill('#username', user); await page.fill('#password', PW)
    await page.getByRole('button', { name: '登录' }).click()
    await page.waitForURL(u => !u.pathname.startsWith('/login'))
    await page.waitForLoadState('networkidle')
    return { ctx, page }
  }
  const go = async (page, url) => { await page.goto(BASE + url); await page.waitForLoadState('networkidle') }

  await step('c', async () => {
    const ctx = await ctxOf(desk({ width: 900, height: 520 })); const page = await ctx.newPage()
    await go(page, '/'); await shot(page, 'c1-home')
    await go(page, '/login'); await shot(page, 'c2-login')
    await ctx.close()
  })

  await step('s', async () => {
    const ctx = await ctxOf(phone); const page = await ctx.newPage()
    await go(page, '/survey/1'); await shot(page, 's1-select-empty')
    await go(page, '/survey/1?school=1&grade=' + encodeURIComponent('三年级') + '&class=' + encodeURIComponent('2班')); await shot(page, 's2-select-prefilled')
    await page.getByRole('button', { name: '开始填写' }).click()
    await page.waitForTimeout(1500); await shot(page, 's3-answer')
    for (let guard = 0; guard < 12; guard++) {
      const names = await page.$$eval('input[type=radio]', els => [...new Set(els.map(e => e.name))])
      for (const n of names) { const opts = page.locator(`input[name="${n}"]`); const c = await opts.count(); await opts.nth(c - 1 - Math.floor(Math.random() * 2)).check() }
      if (await page.getByRole('button', { name: '提交全部评价' }).isEnabled()) break
      await page.getByRole('button', { name: '下一学科' }).click(); await page.waitForTimeout(300)
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await shot(page, 's4-ready-to-submit')
    await page.getByRole('button', { name: '提交全部评价' }).click()
    await page.waitForURL(/success/); await shot(page, 's5-success')
    await ctx.close()
  })

  await step('t', async () => {
    let ctx = await ctxOf(phone); let page = await ctx.newPage()
    await go(page, '/teacher'); await shot(page, 't1-login-phone')
    await go(page, '/teacher?school=CGXX'); await page.getByRole('button', { name: '注册' }).first().click(); await shot(page, 't2-register-phone')
    await page.getByRole('button', { name: '登录' }).first().click()
    await page.fill('input[name=name]', '张伟'); await page.fill('input[name=phone]', '19900000004')
    await page.locator('form').getByRole('button', { name: '登录' }).click()
    await page.waitForURL(/classes/); await page.waitForLoadState('networkidle'); await shot(page, 't3-classes-phone')
    await ctx.close()
    ctx = await ctxOf(desk()); page = await ctx.newPage()
    await go(page, '/teacher')
    await page.fill('input[name=name]', '张伟'); await page.fill('input[name=phone]', '19900000004')
    await page.locator('form').getByRole('button', { name: '登录' }).click()
    await page.waitForURL(/classes/); await page.waitForLoadState('networkidle'); await shot(page, 't4-classes-desktop')
    await ctx.close()
  })

  await step('p', async () => {
    const { ctx, page } = await login('principal1')
    await shot(page, 'p1-home')
    await page.getByRole('button', { name: '生成学生填报链接' }).click()
    await page.waitForTimeout(500)
    const gradeSel = page.locator('select:visible', { has: page.locator('option', { hasText: '不预填年级' }) })
    await gradeSel.selectOption('三年级'); await page.waitForTimeout(300)
    const classSel = page.locator('select:visible', { has: page.locator('option', { hasText: '不预填班级' }) })
    await classSel.selectOption({ index: 2 }); await page.waitForTimeout(300)
    await card(page, 'p2-link-modal', '生成调查链接', 400)
    await go(page, '/principal/teachers'); await shot(page, 'p3-coverage')
    await page.getByRole('cell', { name: '空缺' }).first().click().catch(() => page.getByText('空缺', { exact: true }).first().click())
    await page.waitForTimeout(400); await shot(page, 'p3b-assign')
    await go(page, '/principal/teachers')
    await page.getByRole('button', { name: '年级学科设置' }).click(); await card(page, 'p5-grade-subjects', '勾选各年级开设的学科', 500)
    await go(page, '/principal/teachers')
    await page.getByRole('button', { name: '新学期清空任课' }).click(); await card(page, 'p6-clear', '以确认清空全部任课', 350)
    await go(page, '/principal/teachers')
    await page.getByRole('button', { name: /教师名单/ }).click(); await shot(page, 'p4-teacher-list')
    await go(page, '/principal/statistics'); await shot(page, 'p7-dashboard', { wait: 1500 })
    await ctx.close()
  })
  await step('pdetail', async () => {
    const { ctx, page } = await login('principal1', { width: 1440, height: 700 })
    await go(page, '/principal/statistics'); await page.waitForTimeout(1000)
    await page.locator('tr', { hasText: '张伟' }).first().click(); await page.waitForTimeout(1200)
    await card(page, 'p8-teacher-detail', '教师评价详情', 600, { minH: 600 })
    const classSel = page.locator('select:visible', { has: page.locator('option', { hasText: '全部班级' }) })
    await classSel.selectOption({ index: 4 }); await page.waitForTimeout(1200)
    await card(page, 'p9-teacher-class', '教师评价详情', 600, { minH: 600 })
    await classSel.selectOption({ index: 0 }); await page.waitForTimeout(1000)
    await page.getByRole('button', { name: '矩阵', exact: true }).click(); await card(page, 'p10-matrix', '教师评价详情', 600, { wait: 1000, minH: 600 })
    await page.getByRole('button', { name: '班级对比', exact: true }).click(); await card(page, 'p10b-class-compare', '教师评价详情', 600, { wait: 1000, minH: 600 })
    await ctx.close()
  })
  await step('pexport', async () => {
    const { ctx, page } = await login('principal1')
    await go(page, '/principal/export'); await shot(page, 'p11-export')
    await ctx.close()
  })

  await step('a', async () => {
    const { ctx, page } = await login('admin')
    await shot(page, 'a1-home')
    await go(page, '/admin/schools'); await shot(page, 'a2-schools')
    await page.getByRole('button', { name: '编辑' }).first().click(); await card(page, 'a3-school-edit', '学校代码用于标识学校', 400)
    await go(page, '/admin/subjects'); await shot(page, 'a4-subjects')
    await go(page, '/admin/periods'); await shot(page, 'a5-periods')
    await page.getByRole('button', { name: '编辑' }).first().click(); await card(page, 'a5b-period-edit', '本期学科', 400)
    await go(page, '/admin/periods/1/questions'); await shot(page, 'a6-questions')
    await page.getByRole('button', { name: '编辑' }).first().click(); await card(page, 'a6b-question-edit', '选项配置', 400)
    await go(page, '/admin/users'); await page.getByRole('button', { name: '添加用户' }).click(); await shot(page, 'a7-users')
    await go(page, '/admin/statistics'); await shot(page, 'a8-stats-all', { wait: 1500 })
    await page.getByRole('button', { name: '晨光小学' }).first().click(); await page.waitForTimeout(1500); await shot(page, 'a9-stats-school', { wait: 1000 })
    await go(page, '/admin/export'); await shot(page, 'a10-export')
    await ctx.close()
  })

  await b.close()
  console.log('fails:', fails.join(',') || 'none')
})()
