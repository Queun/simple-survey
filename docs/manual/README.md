# 用户操作手册

按角色分开发放。Word 文件由脚本生成，不提交，需要时重新生成。

| 文件 | 发给谁 |
| --- | --- |
| 评教系统-学生填报指南.docx | 组织学生填报的老师，可转给学生 |
| 评教系统-教师任课登记指南.docx | 全体任课老师，随登记通知一起发 |
| 评教系统-校长操作手册.docx | 校长、教务主任 |
| 评教系统-平台管理员操作手册.docx | 平台运维人员 |
| 评教系统-讨论事项.docx | 内部讨论，不外发 |

## 重新生成

界面改动后重新截图再生成。截图用演示库的副本，因为截图脚本会提交一份学生问卷。需要本机装有 Google Chrome。

```sh
npm run demo:reset            # 可选：重建演示库
cp prisma/dev.db prisma/manual.db
DATABASE_URL=file:./manual.db npx next dev -p 3200   # 另开终端
node scripts/manual/shoot.mjs # 截图到 .manual-shots/
node scripts/manual/build.mjs # 生成 docs/manual/*.docx
```

手册正文写在 `scripts/manual/build.mjs` 里，改文字直接改这个文件。
