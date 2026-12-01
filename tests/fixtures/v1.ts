import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import bcrypt from 'bcryptjs'

export function createV1Fixture(path: string) {
  const db = new DatabaseSync(path)
  try {
    const migrationFiles = execFileSync('git', ['ls-tree', '-r', '--name-only', 'v1-final', 'prisma/migrations'], { encoding: 'utf8' })
    for (const file of migrationFiles.split('\n').filter(f => f.endsWith('/migration.sql'))) {
      db.exec(execFileSync('git', ['show', 'v1-final:' + file], { encoding: 'utf8' }))
    }
    db.exec(`
      INSERT INTO School (id,name,code,grades,classCount) VALUES
        (8,'夹具小学','FIXP','["一年级","二年级"]',1),(19,'夹具高中','FIXH','["高一"]',2);
      INSERT INTO Period (id,name,startDate,endDate,isActive,subjects) VALUES
        (11,'旧春季',1704067200000,1719705600000,0,'["语文","数学"]'),
        (24,'旧秋季',1725148800000,4102444800000,1,'["数学"]');
      INSERT INTO Question (id, periodId, "order", content, options) VALUES
        (16,11,2,'讲解是否清楚','[{"label":"偶尔","score":1},{"label":"经常","score":3},{"label":"总是","score":5}]'),
        (31,24,1,'练习是否合适','[{"label":"否","score":0},{"label":"是","score":2}]');
      INSERT INTO Submission (id,periodId,schoolId,grade,className) VALUES
        (1,11,8,'一年级','9班'),(2,11,8,'一年级','9班'),(3,11,8,'一年级','9班'),
        (4,24,19,'高一','2班');
      INSERT INTO Answer (submissionId,questionId,subject,score)
        SELECT id,16,'语文',1 FROM Submission WHERE periodId=11 UNION ALL
        SELECT id,16,'数学',3 FROM Submission WHERE periodId=11 UNION ALL
        SELECT id,16,'科学',5 FROM Submission WHERE periodId=11;
      INSERT INTO Answer (submissionId,questionId,subject,score) VALUES (4,31,'数学',2),(1,16,'美术',4);
    `)
    const account = db.prepare('INSERT INTO User(username,password,role,schoolId) VALUES(?,?,?,?)')
    const hash = bcrypt.hashSync('fixture-password', 4)
    account.run('fixture-admin', hash, 'ADMIN', null)
    account.run('fixture-principal', hash, 'PRINCIPAL', 8)
  } finally { db.close() }
}
