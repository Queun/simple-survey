// 按角色生成用户操作手册（Word）。先用 shoot.mjs 截图，再运行：
//   node scripts/manual/build.mjs
// 输出到 docs/manual/*.docx（不提交）。
import fs from 'node:fs'
import path from 'node:path'
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, ImageRun, Table, TableRow, TableCell,
  WidthType, BorderStyle, ShadingType, AlignmentType, LevelFormat, PageBreak, TableOfContents,
  Footer, PageNumber, Header,
} from 'docx'

const SHOTS = path.resolve('.manual-shots')
const OUT_DIR = path.resolve('docs/manual')
const FONT = { ascii: 'Arial', hAnsi: 'Arial', eastAsia: '微软雅黑', cs: 'Arial' }
const W = 9026 // A4 正文宽度（DXA）
const EDITION = '讨论稿 · 2026 年 12 月'

// ---------- 排版工具 ----------
const t = (text, o = {}) => new TextRun({ text, font: FONT, ...o })
const runs = s => s.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(p => p.startsWith('**') ? t(p.slice(2, -2), { bold: true }) : t(p))
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const line = { style: BorderStyle.SINGLE, size: 4, color: 'B8C4D2' }

function pngSize(file) { const b = fs.readFileSync(file); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), data: b } }

function builder() {
  const body = []
  const stepRefs = []
  const add = (...xs) => xs.flat().forEach(x => body.push(x))
  const P = s => new Paragraph({ children: runs(s), spacing: { after: 120, line: 320 } })
  const H1 = (s, newPage = true) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [t(s)], pageBreakBefore: newPage })
  const H2 = s => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [t(s)] })
  const H3 = s => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [t(s)] })
  const B = s => new Paragraph({ children: runs(s), numbering: { reference: 'bullets', level: 0 }, spacing: { after: 60, line: 300 } })
  const steps = list => { const ref = 'steps' + stepRefs.length; stepRefs.push(ref); return list.map(s => new Paragraph({ children: runs(s), numbering: { reference: ref, level: 0 }, spacing: { after: 60, line: 300 } })) }
  const box = (s, fill, border) => new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [W],
    rows: [new TableRow({ children: [new TableCell({
      width: { size: W, type: WidthType.DXA }, shading: { fill, type: ShadingType.CLEAR, color: 'auto' },
      margins: { top: 100, bottom: 100, left: 160, right: 160 },
      borders: { top: none, bottom: none, right: none, left: { style: BorderStyle.SINGLE, size: 24, color: border } },
      children: (Array.isArray(s) ? s : [s]).map(x => new Paragraph({ children: runs(x), spacing: { after: 40, line: 300 } })),
    })] })],
  })
  const Note = s => [box(s, 'FFF7E6', 'F0B44C'), gap()]
  const Tip = s => [box(s, 'EAF3FF', '3B82F6'), gap()]
  const gap = () => new Paragraph({ children: [], spacing: { after: 60 } })
  function img(name, widthCm, caption, keepNext = true) {
    const { w, h, data } = pngSize(path.join(SHOTS, name + '.png'))
    const wpx = Math.round(widthCm / 2.54 * 96), hpx = Math.round(wpx * h / w)
    const out = [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 40 }, keepNext,
      children: [new ImageRun({ type: 'png', data, transformation: { width: wpx, height: hpx }, altText: { title: caption, description: caption, name } })] })]
    if (caption) out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [t(caption, { size: 18, color: '666666' })] }))
    return out
  }
  function row(items, widthCm = 4.4) {
    const colW = Math.floor(W / items.length)
    return new Table({
      width: { size: colW * items.length, type: WidthType.DXA }, columnWidths: Array(items.length).fill(colW), alignment: AlignmentType.CENTER,
      borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none },
      rows: [new TableRow({ children: items.map(([name, cap]) => new TableCell({
        width: { size: colW, type: WidthType.DXA }, borders: { top: none, bottom: none, left: none, right: none }, children: img(name, widthCm, cap, false),
      })) })],
    })
  }
  function table(headers, rows, widths) {
    const cell = (s, head, i) => new TableCell({
      width: { size: widths[i], type: WidthType.DXA }, margins: { top: 60, bottom: 60, left: 100, right: 100 },
      shading: head ? { fill: 'E8EEF6', type: ShadingType.CLEAR, color: 'auto' } : undefined,
      children: String(s).split('\n').map(l => new Paragraph({ children: head ? [t(l, { bold: true })] : runs(l), spacing: { after: 0, line: 280 } })),
    })
    return [new Table({
      width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths,
      borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
      rows: [new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, true, i)) }),
        ...rows.map(r => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, false, i)) }))],
    }), gap()]
  }
  // 长文档：封面 + 目录；短文档：首页标题块
  function cover(title, audience) {
    add(
      new Paragraph({ spacing: { before: 2600 }, children: [] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [t('学校匿名评教系统', { size: 56, bold: true, color: '1F3A5F' })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 }, children: [t(title, { size: 40, color: '1F3A5F' })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [t(EDITION, { size: 24, color: '555555' })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [t('适用对象：' + audience, { size: 22, color: '555555' })] }),
      new Paragraph({ spacing: { before: 3000 }, alignment: AlignmentType.CENTER, children: [t('本手册截图来自演示环境，学校、教师和评分均为虚构数据。', { size: 18, color: '888888' })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, children: [t('系统部署后，文中的 <地址> 替换为实际访问地址。', { size: 18, color: '888888' })] }),
      new Paragraph({ children: [new PageBreak()] }),
      new Paragraph({ children: [t('目录', { size: 32, bold: true })], spacing: { after: 200 } }),
      new TableOfContents('目录', { hyperlink: true, headingStyleRange: '1-2' }),
    )
  }
  function titleBlock(title, audience) {
    add(
      new Paragraph({ spacing: { after: 80 }, children: [t('学校匿名评教系统', { size: 24, color: '555555' })] }),
      new Paragraph({ spacing: { after: 80 }, children: [t(title, { size: 44, bold: true, color: '1F3A5F' })] }),
      new Paragraph({ spacing: { after: 320 }, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: '1F3A5F', space: 6 } },
        children: [t(`适用对象：${audience}　|　${EDITION}`, { size: 20, color: '666666' })] }),
    )
  }
  async function save(file, headerText, { titlePage }) {
    const heading = (size, before, after, level, color = '1F3A5F') => ({ run: { font: FONT, size, bold: true, color }, paragraph: { spacing: { before, after }, keepNext: true, outlineLevel: level } })
    const doc = new Document({
      creator: 'Simple Survey', title: headerText,
      styles: {
        default: { document: { run: { font: FONT, size: 21 } } },
        paragraphStyles: [
          { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, ...heading(34, 240, 240, 0) },
          { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, ...heading(28, 320, 140, 1) },
          { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, ...heading(23, 240, 100, 2, '2B4C7E') },
        ],
      },
      numbering: { config: [
        { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 480, hanging: 280 } } } }] },
        ...stepRefs.map(reference => ({ reference, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 480, hanging: 320 } } } }] })),
      ] },
      features: { updateFields: titlePage },
      sections: [{
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1300, left: 1440, right: 1440 } }, titlePage },
        headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [t(headerText, { size: 16, color: '999999' })] })] }) },
        footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [t('第 ', { size: 18, color: '888888' }), new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '888888', font: FONT }), t(' 页', { size: 18, color: '888888' })] })] }) },
        children: body,
      }],
    })
    const out = path.join(OUT_DIR, file)
    fs.writeFileSync(out, await Packer.toBuffer(doc))
    console.log('wrote', out)
  }
  return { add, P, H1, H2, H3, B, steps, Note, Tip, img, row, table, cover, titleBlock, save }
}

// ---------- 共用内容 ----------
const anonymity = d => [
  d.B('学生不需要登录，系统不记录能识别学生身份的信息。'),
  d.B('任何角色都看不到单份答卷，只能看到汇总结果。'),
  d.B('任何统计格少于 **3 份**答卷时，只显示份数，不显示得分，防止有人推断出是哪个学生打的分。导出的 Excel 里这类得分留空。'),
  d.B('老师本人和其他老师都看不到评价结果，只有本校校长能看。'),
]
const rolesTable = d => d.table(['角色', '怎么进入', '能做什么', '不能做什么'], [
  ['学生', '学校发的填报链接，免登录', '选择学校、年级、班级，给本班各科任课老师打分', '看不到任何结果'],
  ['教师', '首页“教师任课登记”，用姓名＋手机号登录', '注册、登记自己任教的班级和学科', '看不到任何评价结果'],
  ['校长', '首页“管理员 / 校长登录”', '查看本校看板；管理本校教师名单和任课；生成学生填报链接；导出本校数据', '看不到其他学校的数据'],
  ['平台管理员', '首页“管理员 / 校长登录”', '管理学校、学科、调研期、题目和账号；查看各校统计并做跨校比较', '没有老师维度：不提供老师列表和老师详情'],
], [1300, 2300, 3200, 2226])
const scoreRule = d => d.P('每道题按“平均分 ÷ 该题满分 × 100”折算成百分制，保留 1 位小数。学生的评分记在提交当时的任课老师名下，之后即使调整任课，已经提交的评分也不会改归属。')
const loginPage = (d, admin = false) => [
  ...d.img('c1-home', 10, '首页：校长和管理员点“管理员 / 校长登录”'),
  ...d.img('c2-login', 9, '管理员 / 校长登录页'),
  d.B('输入用户名和密码，点“登录”，系统按账号自动进入对应后台。'),
  d.B('登录有效期 12 小时，到期后需要重新登录。'),
  d.B('多人共用一台电脑时，用完请点右上角“退出登录”。'),
  ...(admin ? [] : [d.B('系统目前没有自助修改密码。忘记密码请联系平台管理员重新设置。')]),
]

// ---------- 学生 ----------
async function studentGuide() {
  const d = builder()
  d.titleBlock('学生填报指南', '学生，以及组织学生填报的老师')
  d.add(
    d.H1('一、填写须知', false),
    d.B('**匿名填写**：不需要账号，系统不记录你是谁，老师看不到是谁填的。'),
    d.B('给本班每一门课的任课老师打分，每门课的题目相同，都是单选题。'),
    d.B('**每门课都答完才能提交**，提交后不能修改。'),
    d.B('电脑和手机都可以填。'),
    d.H1('二、填写步骤', false),
    d.H2('第 1 步：打开链接，选择班级'),
    ...d.steps([
      '打开老师发来的填报链接。',
      '在“选择你的班级”里依次选择**学校**、**年级**、**班级**。如果链接已经选好，核对一下是不是自己的班。',
      '点“**开始填写**”。',
    ]),
    d.row([['s1-select-empty', '自己选择学校、年级、班级'], ['s2-select-prefilled', '链接已选好，直接开始']]),
    d.H2('第 2 步：逐科答题'),
    d.P('页面上方是本班的学科卡片，写着“学科 · 某某老师”和完成状态（“待完成”或“✓ 已完成”）。'),
    ...d.steps([
      '点一张学科卡片，回答这门课的所有题目。',
      '答完后点页面底部的“**下一学科**”，系统会跳到下一个还没答完的学科。',
      '所有学科都完成后，底部显示“已完成 N / N 个学科”，“**提交全部评价**”按钮变为可点。',
    ]),
    d.row([['s3-answer', '学科卡片和题目'], ['s4-ready-to-submit', '全部完成后才能提交']]),
    d.B('答题中途会自动保存。不小心关掉页面，在同一台电脑重新进入同一个班，会恢复刚才的答案。'),
    d.B('选错了班，点顶部的“返回选班”。'),
    d.H2('第 3 步：提交'),
    d.P('点“**提交全部评价**”，看到“提交成功！”就完成了。如果下一位同学要用这台电脑，点“**下一位同学填写**”，学校、年级和班级会保留。'),
    d.row([['s5-success', '提交成功']], 3.4),
    d.H1('三、常见提示', false),
    ...d.table(['看到的提示', '怎么办'], [
      ['该调研期尚未开始 / 已结束 / 已关闭', '现在不在填报时间内，请告诉老师。'],
      ['本班暂未登记任课老师，请联系老师', '学校还没登记本班的任课老师，请告诉老师。'],
      ['本期暂未设置题目，请联系老师', '问卷还没准备好，请告诉老师。'],
      ['学科、任课或题目已变更，请重新进入填写', '点“返回选班”，重新点“开始填写”。'],
      ['提交过于频繁，请稍后再试', '等一分钟再点提交。'],
    ], [3600, 5426]),
    d.H1('四、给组织填报老师的提醒', false),
    d.B('**开始前**：确认学生页面顶部显示的“学校 · 年级 · 班级”是本班。提交后无法撤回，也查不到是哪一份。'),
    d.B('**离开前**：确认每位学生都点了“提交全部评价”并看到“提交成功！”。没提交就离开，下一位同学进入同一个班时会看到上一位留下的答案。'),
    d.B('**不要重复填写**：系统不限制一台电脑或一个人提交几次（机房共用网络，无法按电脑区分），需要现场组织避免同一个学生填两次。'),
    d.B('问卷里只出现本班已经登记了任课老师的学科。发现少了某门课，请联系教务处。'),
  )
  await d.save('评教系统-学生填报指南.docx', '学校匿名评教系统 · 学生填报指南', { titlePage: false })
}

// ---------- 教师 ----------
async function teacherGuide() {
  const d = builder()
  d.titleBlock('教师任课登记指南', '任课教师')
  d.add(
    d.H1('一、说明', false),
    d.P('学校本学期开展学生匿名评教。学生会给本班各科的任课老师打分，所以需要先由老师登记自己教哪些班的哪些学科。老师在系统里只做这一件事，电脑和手机都能操作。'),
    d.B('**老师看不到任何评价结果**，其他老师也看不到你的结果，只有本校校长能看。'),
    d.B('学生是匿名填写的，任何人都看不到单份答卷；份数少于 3 份的结果不显示分数。'),
    d.B('只有已经登记了任课老师的学科才会出现在学生问卷里，请在学校通知的时间内完成登记。'),
    d.H1('二、第一次使用：注册', false),
    ...d.steps([
      '打开学校发的登记链接（形如 <地址>/teacher?school=学校代码）。',
      '点顶部的“**注册**”页签。',
      '确认“所在学校”（用学校发的链接打开时已自动选好），填写本人**姓名**、**手机号**和**登记口令**。登记口令是 6 位数字，见学校发的通知。',
      '点“**注册并登记任课**”，进入任课登记页。',
    ]),
    d.row([['t2-register-phone', '注册'], ['t1-login-phone', '以后直接登录']], 3.8),
    d.H1('三、以后再来：登录', false),
    d.P('在“登录”页签填写注册时的**姓名**和**完整手机号**，点“登录”。老师没有密码，登录也不需要口令。'),
    d.B('同一手机号 15 分钟内输错 5 次会被锁定，提示“登录失败次数过多，请在 15 分钟后再试”。'),
    d.B('提示“该手机号已登记，请直接登录”时，说明已经注册过（可能是学校统一导入的），直接登录即可。'),
    d.H1('四、勾选任教的班级和学科', false),
    ...d.steps([
      '在“我的任课登记”页勾选自己任教的班级和学科。电脑上是一张“年级 / 班级 × 学科”的表格；手机上按年级折叠显示。',
      '取消勾选就是撤销登记。',
      '点底部的“**保存任课**”，看到“任课已保存”即完成。',
    ]),
    ...d.img('t4-classes-desktop', 12.5, '电脑上的任课登记表'),
    d.row([['t3-classes-phone', '手机上的任课登记']], 3.6),
    d.P('表格里的几种格子：'),
    ...d.table(['显示', '含义'], [
      ['可勾选的空格', '还没人登记，可以勾选'],
      ['已勾选', '自己已登记，可以取消'],
      ['灰色，“已由某某老师登记”', '已被别的老师登记，不能勾选。一个班的一门课只能有一位任课老师'],
      ['灰色，“不开设”', '这个年级不开这门课'],
    ], [3200, 5826]),
    d.H1('五、常见问题', false),
    ...d.table(['问题', '解答'], [
      ['登记错了怎么办？', '取消勾选错的格子，勾选正确的，再点“保存任课”。'],
      ['我教的课显示“已由某某老师登记”？', '请联系学校教务处，由学校改派给你。'],
      ['姓名或手机号填错了、换了手机号？', '老师不能自己修改，请联系学校教务处修改。'],
      ['忘了注册时用的哪个手机号？', '请联系学校教务处查询。'],
      ['我在两所学校任教？', '一个手机号只能属于一所学校，目前不支持在两所学校登记，请联系学校。'],
      ['两位老师合上一门课？', '目前一个班的一门课只能登记一位老师，请和学校商量由谁登记。'],
      ['我能看到学生给我的评价吗？', '不能。评价结果只有本校校长能看到。'],
    ], [3400, 5626]),
  )
  await d.save('评教系统-教师任课登记指南.docx', '学校匿名评教系统 · 教师任课登记指南', { titlePage: false })
}

// ---------- 校长 ----------
async function principalGuide() {
  const d = builder()
  d.cover('校长操作手册', '校长、教务主任等学校管理人员')
  d.add(
    d.H1('一、系统简介'),
    d.P('学校匿名评教系统用于开展学生匿名评教：学生用电脑或手机给本班各科任课老师打分，校长在后台查看本校的评价结果。'),
    d.H2('1.1 角色与权限'),
    ...rolesTable(d),
    d.H2('1.2 匿名保护'),
    ...anonymity(d),
    d.H2('1.3 得分怎么算'),
    scoreRule(d),
    d.H2('1.4 一学期的工作流程'),
    ...d.table(['顺序', '谁来做', '做什么', '本手册章节'], [
      ['1', '平台管理员', '开通学校、校长账号，设置本期调研和题目', '—'],
      ['2', '校长', '设置各年级开设的学科', '3.2'],
      ['3', '校长', '把登记通知发到老师群，或用 Excel 批量导入教师', '3.1、3.5'],
      ['4', '教师', '注册并勾选自己任教的班级和学科（见《教师任课登记指南》）', '—'],
      ['5', '校长', '查看任课覆盖表，补齐空缺', '3.3'],
      ['6', '校长', '生成学生填报链接，安排学生填写', '第四章'],
      ['7', '校长', '在评价看板查看结果，导出 Excel', '第五章、第六章'],
      ['8', '校长', '新学期开始时清空任课，让老师重新登记', '3.6'],
    ], [800, 1500, 5026, 1700]),
    ...d.Note('**先登记老师，再安排学生填报。**问卷里只会出现已经登记了任课老师的学科；某个班某门课没人登记，学生就评不了这门课。'),
    d.H1('二、登录与本校看板'),
    d.H2('2.1 登录'),
    d.P('校长账号由平台管理员开设并绑定学校，一所学校可以有多个账号（例如校长和教务主任各一个），权限相同。'),
    ...loginPage(d),
    d.H2('2.2 本校看板（首页）'),
    d.P('登录后左侧菜单有四项：**本校看板**、**教师管理**、**本校统计**、**数据导出**。所有数据只限本校。首页显示当前调研期的本期提交份数、参与班级 / 总班级、全校均分、已登记老师。'),
    ...d.img('p1-home', 14.5, '图 2-1 校长首页'),
    d.H1('三、教师管理'),
    d.P('教师管理页用来让老师登记、查看登记进度、修正任课，分为“任课覆盖表”和“教师名单”两个页签。'),
    ...d.img('p3-coverage', 14.5, '图 3-1 教师管理：任课覆盖表'),
    d.H2('3.1 通知老师登记'),
    ...d.steps([
      '页面右上角显示本校的**登记口令**（6 位数字）。',
      '点“**复制登记通知**”，得到一段包含登记链接和口令的完整通知，直接发到老师群。同时可以把《教师任课登记指南》一起发给老师。',
      '口令外泄时点“**更换口令**”。旧口令立即失效，已注册的老师不受影响，照常登录。',
    ]),
    d.P('复制出来的通知如下：'),
    ...d.Tip(['各位老师好！某某学校本学期开展学生匿名评教，请先登记您任教的班级和学科。', '登记链接：<地址>/teacher?school=学校代码', '本校登记口令：6 位数字', '首次使用请点“注册”，填写本人姓名、手机号和登记口令。已登记的老师可直接用姓名和手机号登录。', '登录后勾选您任教的班级和学科，点“保存任课”。如发现任课已被占用或登记有误，请联系教务处。']),
    ...d.Note('登记口令只放在通知里，不在链接里。外人拿到链接也不能冒名注册本校老师。'),
    d.H2('3.2 年级学科设置'),
    d.P('点“**年级学科设置**”，勾选每个年级开设的学科，点“保存年级学科设置”。不开设的学科不会出现在老师登记表、覆盖表和学生问卷里。已经有老师登记的学科不能取消开设，系统会列出相关班级和老师，需要先清掉那些任课。'),
    ...d.img('p5-grade-subjects', 14, '图 3-2 按年级设置开设学科'),
    d.H2('3.3 任课覆盖表：查看进度、改派任课'),
    d.B('表头显示“覆盖率 X%（已登记 a / b）”。'),
    d.B('每格显示任课老师姓名；没人登记的显示红色“**空缺**”，不开设的显示灰色“不开设”。'),
    d.B('**点任意一格**会出现下拉框，可以指定老师、改派给别的老师，或选“空缺（清空任课）”。老师登记错了或被别人占了，都在这里处理。'),
    ...d.img('p3b-assign', 14.5, '图 3-3 点格子直接指定或改派老师'),
    d.H2('3.4 教师名单'),
    d.P('“教师名单”页签列出本校所有老师，显示姓名、手机号、来源（自主注册或后台登记）和任课数。可以按姓名或手机号搜索，或只看本学期有任课的老师。'),
    d.B('“**新增教师**”：手工添加一位老师（姓名、手机号）。'),
    d.B('“**编辑**”：修改老师的姓名或手机号。老师自己不能改，需要校长在这里改。'),
    d.B('“**删除**”：删除老师并清空其任课。已经有评价记录的老师不能删除。'),
    ...d.img('p4-teacher-list', 14.5, '图 3-4 教师名单'),
    d.H2('3.5 用 Excel 批量导入教师'),
    ...d.steps([
      '点“**下载导入模板**”，得到 teachers-template.xlsx。',
      '按列填写：**姓名、手机号、年级、班级、学科**。一行对应一个“班级＋学科”；一位老师教多个班或多门课就写多行。只填姓名和手机号也可以，只建老师不登记任课。',
      '点“**导入 Excel**”，选择填好的文件。',
    ]),
    d.B('年级、班级、学科的写法要和系统里完全一致，班级写成“1班”这种格式。'),
    d.B('**只要有一行出错，整份文件都不导入。**页面会逐行列出错误原因，改好后重新导入。'),
    d.B('导入只新增，不会覆盖或删除已有的任课。'),
    d.B('“**导出名单和任课**”可以把当前名单导出成同样格式的 Excel，方便留底或修改后再导入。'),
    d.H2('3.6 新学期清空任课'),
    d.P('新学期老师任课调整后，点覆盖表上方的“**新学期清空任课**”。为防止误操作，需要在输入框里完整输入学校全称才能确认。清空后覆盖率归零，老师需要重新登记；老师账号和历史评价结果都会保留。'),
    ...d.img('p6-clear', 9, '图 3-5 清空任课需要输入学校全称确认'),
    ...d.Note(['建议先点弹窗里的“先导出当前名单和任课”留底，清空后再更换登记口令，并重新发登记通知。', '本期调研还在进行时不要清空，否则学生将看不到老师，无法继续填写。']),
    d.H1('四、组织学生填报'),
    d.H2('4.1 生成学生填报链接'),
    ...d.steps([
      '在首页点“**生成学生填报链接**”（只有调研期进行中才显示这个按钮）。',
      '选择年级和班级。都可以不选，不选的项由学生自己选择。',
      '点“**复制**”，把链接发给上课老师。',
    ]),
    ...d.img('p2-link-modal', 11, '图 4-1 生成预填链接'),
    ...d.Tip('建议每个班生成一条预填好年级和班级的链接。学生打开后直接点“开始填写”，最不容易选错班。'),
    d.H2('4.2 学生怎么填'),
    d.P('学生打开链接后确认班级，逐科回答同样的题目，所有学科都答完后点“提交全部评价”。详细步骤见《学生填报指南》，可以和链接一起发给组织填报的老师。'),
    d.row([['s3-answer', '学生答题页面'], ['s5-success', '提交成功']], 4.6),
    d.H2('4.3 安排建议'),
    d.B('适合在信息课上用机房电脑填写，每个班安排一节课的一部分时间。'),
    d.B('提醒学生一定要提交后再离开。没提交就离开，下一位同学进入同一个班时会看到上一位留下的答案。'),
    d.B('系统不限制一台电脑或一个人提交几次，需要现场组织避免重复填写。'),
    d.B('问卷里只出现同时满足三个条件的学科：在本期调研学科里、本年级开设、已经登记了任课老师。'),
    d.H1('五、评价看板'),
    d.P('点左侧“**本校统计**”进入教学评价看板。顶部选择调研期、年级、学科，下面所有内容随之变化，页面不刷新。'),
    ...d.img('p7-dashboard', 14.5, '图 5-1 教学评价看板'),
    ...d.table(['区域', '内容'], [
      ['四张数据卡片', '当前均分、答卷份数、参与班级、参评教师'],
      ['概览对比', '可切换“学科均分”“年级均分”“年级 × 学科”“各题得分”。点图中的条或格子，会按对应年级或学科筛选'],
      ['教师列表', '每位老师的学科、份数、均分；可搜索姓名，可按均分从高到低或从低到高排序'],
      ['教师详情', '点教师列表中的一位老师后出现，见下文'],
    ], [2200, 6826]),
    d.H2('查看一位老师的详情'),
    ...d.steps([
      '在教师列表点一位老师。右侧出现这位老师的均分、份数、中位数、最高和最低分。屏幕较窄时详情从右侧滑出。',
      '老师兼教几门课时，上方出现学科页签，也可以看“全部学科”。',
      '在“班级”里选一个班，可以看这个班对他每道题的评价，“较全部”一列显示这个班与他所有班平均的差。',
      '“各题得分”下可以切换“**列表**”和“**矩阵**”：矩阵把他教的各班横向排开，颜色越深分数越高。',
      '切到“**班级对比**”，看哪个班评价最高、哪个最低。',
    ]),
    d.row([['p8-teacher-detail', '图 5-2 老师详情：各题得分'], ['p9-teacher-class', '图 5-3 选一个班，看与平均的差']], 7.6),
    d.row([['p10-matrix', '图 5-4 矩阵：各班横向比较'], ['p10b-class-compare', '图 5-5 班级对比']], 7.6),
    ...d.Note('份数少于 3 份的位置显示“— 样本不足”，不显示得分。'),
    d.H1('六、数据导出'),
    d.P('两种方式：在评价看板右上角点“**导出当前范围**”，按当前筛选的年级和学科导出；或进入左侧“数据导出”，选择调研期后点“**下载 Excel**”。'),
    ...d.img('p11-export', 14.5, '图 6-1 数据导出'),
    d.P('导出的工作簿包含：老师汇总、老师与班级明细、老师 × 班级 × 题目、学科与年级汇总。受匿名保护（少于 3 份）的得分在 Excel 里留空。'),
    d.H1('七、常见问题'),
    ...d.table(['问题', '解答'], [
      ['老师忘了用哪个手机号注册？', '在“教师管理 → 教师名单”里按姓名搜索。'],
      ['老师登记错了班级或学科？', '老师自己取消勾选后保存；或校长在覆盖表里点该格改派。'],
      ['老师说格子被别人占了？', '在覆盖表里点该格，改派给正确的老师。'],
      ['老师在两所学校任教？', '一个手机号只能属于一所学校，目前不支持同一位老师在两校登记。'],
      ['两位老师合上一门课？', '目前不支持，每个“班级＋学科”只能有一位任课老师。'],
      ['学生提交后发现选错了班？', '系统不保存学生身份，提交后无法撤回或修改。请提醒学生开始前核对班级。'],
      ['为什么某个格子只显示份数，没有分数？', '答卷少于 3 份，为保护匿名隐藏了得分。'],
      ['调整任课后，之前的评分会算到新老师头上吗？', '不会。评分记在学生提交时的任课老师名下。'],
      ['首页没有“生成学生填报链接”按钮？', '当前没有进行中的调研期，请联系平台管理员。'],
      ['忘记密码？', '联系平台管理员重新设置。'],
    ], [3400, 5626]),
  )
  await d.save('评教系统-校长操作手册.docx', '学校匿名评教系统 · 校长操作手册（讨论稿）', { titlePage: true })
}

// ---------- 平台管理员 ----------
async function adminGuide() {
  const d = builder()
  d.cover('平台管理员操作手册', '平台管理员')
  d.add(
    d.H1('一、系统简介'),
    d.P('平台管理员负责搭建和维护系统：管理学校、学科、调研期、题目和账号，并查看各校统计。学校内部的教师登记、任课管理和学生填报由校长负责，见《校长操作手册》。'),
    d.H2('1.1 角色与权限'),
    ...rolesTable(d),
    ...d.Note('管理员的统计和校长同一口径，但**没有老师维度**，不提供老师列表和老师详情。这是为了让平台不做到老师这么细；需要了解某位老师的情况，请联系该校校长。'),
    d.H2('1.2 匿名保护'),
    ...anonymity(d),
    d.H2('1.3 得分怎么算'),
    scoreRule(d),
    d.H2('1.4 开通一所学校'),
    ...d.table(['顺序', '做什么', '本手册章节'], [
      ['1', '在学科管理里确认学科齐全', '4'],
      ['2', '创建学校：名称、代码、年级和班级数，设置各年级开设的学科', '3'],
      ['3', '在账号管理里创建校长账号并绑定学校，把用户名和密码交给学校', '7'],
      ['4', '创建本期调研期，勾选学科，配置题目', '5、6'],
      ['5', '学校完成老师登记后，学生即可在调研期内填写', '—'],
      ['6', '在数据统计里查看各校情况，导出 Excel', '8、9'],
    ], [800, 6426, 1800]),
    d.H1('二、登录与平台概况'),
    ...loginPage(d, true),
    d.P('登录后左侧菜单有：看板、学校管理、学科管理、调研期管理、账号管理、数据统计、数据导出。首页显示学校数、本期提交份数和教师登记覆盖率。'),
    ...d.img('a1-home', 14.5, '图 2-1 平台概况'),
    d.H1('三、学校管理'),
    d.P('每所学校一张卡片，显示学校名称、代码、班级数、校长数和提交数。卡片上有“编辑”“删除”“教师管理”三个按钮。'),
    ...d.img('a2-schools', 14.5, '图 3-1 学校管理'),
    ...d.steps([
      '点“**创建学校**”，填写学校名称和学校代码（字母和数字，创建后不建议修改）。',
      '选择学段类型（小学、初中、高中），系统自动填好年级列表，也可以手工修改，用逗号分隔。',
      '填写每年级班级数，也可以逐个年级单独调整。班级自动命名为“1班”“2班”……',
      '点“创建”。系统自动为学校生成 6 位登记口令。',
    ]),
    ...d.img('a3-school-edit', 8, '图 3-2 创建 / 编辑学校'),
    d.B('编辑学校时可以设置各年级开设的学科。'),
    d.B('已经有任课或答卷的班级不能通过减少班级数删掉。'),
    d.B('“教师管理”进入该校的教师管理页，功能和校长端一致（口令、登记通知、导入导出、覆盖表、教师名单、清空任课），但年级学科设置要在“编辑”里改。'),
    ...d.Note('**删除学校无法撤销**：会解绑该校所有校长账号，并删除该校的班级、教师、任课关系和答卷。'),
    d.H1('四、学科管理'),
    d.P('维护全平台的学科列表和显示顺序。学科已被调研期、任课或答卷使用时不能删除。'),
    ...d.img('a4-subjects', 14.5, '图 4-1 学科管理'),
    d.H1('五、调研期管理'),
    d.P('一个调研期就是一轮评教，例如“2026 秋季学期学生评教”。学生只能在调研期**开启**、并且在开始日期到结束日期之间时填写（按北京时间，结束日当天全天有效）。'),
    ...d.img('a5-periods', 14.5, '图 5-1 调研期管理'),
    ...d.steps([
      '点“**创建调研期**”，填写名称、开始日期、结束日期。',
      '勾选本期学科。',
      '勾选“开启此调研期”，点“保存”。',
      '点“**配置题目**”，添加本期题目（见第六章）。',
    ]),
    ...d.img('a5b-period-edit', 10, '图 5-2 创建 / 编辑调研期'),
    ...d.table(['卡片上的按钮', '作用'], [
      ['关闭 / 开启', '暂停或恢复学生填写。链接不变，重新开启后原链接马上恢复可用'],
      ['编辑', '修改名称、日期和学科'],
      ['配置题目', '进入题目配置页'],
      ['查看学生页面', '在新窗口打开学生问卷'],
      ['生成链接', '生成学生填报链接，比校长端多一个“学校”选项'],
      ['删除', '删除本期所有题目和提交数据，无法撤销'],
    ], [2400, 6626]),
    ...d.Note('卡片上的“进行中”标签只看开关，不看日期。日期没到或已过时，学生仍然打不开，校长首页也不显示“生成学生填报链接”。'),
    d.H1('六、题目配置'),
    d.P('题目跨学科共用，学生对每个学科回答同样的题目。每道题是单选量表，分值由选项决定。'),
    ...d.img('a6-questions', 14.5, '图 6-1 题目配置'),
    d.B('“**创建题目**”：填写题目内容和选项。默认 5 个选项（非常满意 5 分到非常不满意 1 分），可以增删和改分值。'),
    d.B('“**复制为模板**”：以现有题目为底稿新建一道题。'),
    d.B('题目左侧的箭头按钮调整顺序。'),
    d.B('已经有人回答的题目不能删除。修改已有答卷的题目，系统不会提醒，请在开始填报前定稿。'),
    ...d.img('a6b-question-edit', 10, '图 6-2 编辑题目和选项'),
    d.H1('七、账号管理'),
    d.P('管理员和校长账号都在这里创建（页面标题为“用户管理”）。'),
    ...d.steps([
      '点“**添加用户**”。',
      '填写用户名和密码，角色选“校长 (PRINCIPAL)”，在“绑定学校”里选择学校（校长必须绑定学校）。',
      '点“创建”，把用户名和密码交给学校。',
    ]),
    ...d.img('a7-users', 14.5, '图 7-1 账号管理：创建校长账号'),
    d.B('一所学校可以有多个校长账号，权限相同。'),
    d.B('系统没有自助修改密码。重设密码：点该账号的编辑（铅笔图标），填新密码；密码一栏留空表示不修改。管理员改自己的密码也走这里。'),
    d.B('不能删除当前登录的账号。'),
    d.H1('八、数据统计'),
    d.P('和校长端同一套看板，多一个“学校”筛选。看“全部学校”时显示各校对比：学校均分条形图、各校对比表（份数、参与班级、均分、各学科），点校名进入该校。'),
    ...d.img('a8-stats-all', 14.5, '图 8-1 各校对比'),
    d.P('选中一所学校后，可以看该校各年级、各学科、各班整体得分和各题得分，但没有老师列表和老师详情。'),
    ...d.img('a9-stats-school', 14.5, '图 8-2 单校统计（无老师维度）'),
    d.H1('九、数据导出'),
    d.P('选择调研期后下载 Excel。全区导出包含全区概况、各校概况、各校学科、各校各题和各题得分。要导出单校，在数据统计里选好学校后点“导出当前范围”。'),
    ...d.img('a10-export', 14.5, '图 9-1 数据导出'),
    d.H1('十、常见问题'),
    ...d.table(['问题', '解答'], [
      ['学生打开链接提示“尚未开始 / 已结束 / 已关闭”？', '检查调研期的开关和起止日期。'],
      ['校长首页没有“生成学生填报链接”？', '当前没有开启且在日期内的调研期。'],
      ['学生问卷里少了某门课？', '检查三处：本期学科是否勾选、该年级是否开设、该班这门课是否已有老师登记。'],
      ['校长登录提示“账号尚未绑定学校”？', '在账号管理里编辑该账号，绑定学校。'],
      ['学科或题目删不掉？', '已被调研期、任课或答卷使用，不能删除。'],
      ['提示“记录重复，请检查名称、代码或编号”？', '用户名、学校代码或手机号与已有记录重复。'],
      ['想看某位老师的评价？', '管理员端没有老师维度，请联系该校校长。'],
    ], [3600, 5426]),
  )
  await d.save('评教系统-平台管理员操作手册.docx', '学校匿名评教系统 · 平台管理员操作手册（讨论稿）', { titlePage: true })
}

// ---------- 讨论事项（内部） ----------
async function discussion() {
  const d = builder()
  d.titleBlock('操作手册讨论事项', '内部讨论，不随手册外发')
  d.add(
    d.P('整理操作手册时发现以下几处，需要和学校确认做法，或决定是否调整系统。都是现有系统的实际行为，尚未改动。'),
    ...d.table(['编号', '事项', '现状', '需要确认'], [
      ['1', '重复填写', '系统不限制一个学生或一台电脑提交几次（机房共用出口 IP，无法按电脑限制）', '是否接受“靠现场组织避免重复”'],
      ['2', '机房草稿残留', '学生没提交就离开，下一位进入同一个班会看到上一位的草稿', '是否需要加“清除草稿 / 换人”按钮'],
      ['3', '修改密码', '校长和管理员都没有自助改密码，只能由管理员重设', '是否需要校长自助改密码'],
      ['4', '跨校任教', '一个手机号只能属于一所学校', '试点学校是否有跨校任教的老师'],
      ['5', '合上一门课', '每个班的每门课只能有一位任课老师', '是否有走班、合班或两位老师合上一门课'],
      ['6', '校长账号人数', '一所学校可开多个校长账号，权限完全相同', '每校开几个，教务主任是否也看全部结果'],
      ['7', '老师登记的学科范围', '老师登记页列出全部学科；覆盖表只列当期调研的学科', '是否改为只显示当期学科'],
      ['8', '题目修改', '已经有答卷后修改题目，系统不提醒', '是否在有答卷后锁定题目'],
    ], [700, 1700, 3826, 2800]),
    d.H2('手册分发'),
    ...d.table(['文档', '发给谁'], [
      ['学生填报指南', '组织学生填报的老师（信息课老师、班主任），可转给学生'],
      ['教师任课登记指南', '全体任课老师，随登记通知一起发'],
      ['校长操作手册', '校长、教务主任'],
      ['平台管理员操作手册', '平台运维人员（我方）'],
    ], [3000, 6026]),
  )
  await d.save('评教系统-讨论事项.docx', '学校匿名评教系统 · 讨论事项（内部）', { titlePage: false })
}

fs.mkdirSync(OUT_DIR, { recursive: true })
await studentGuide()
await teacherGuide()
await principalGuide()
await adminGuide()
await discussion()
