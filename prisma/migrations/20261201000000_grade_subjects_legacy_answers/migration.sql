-- CreateTable
CREATE TABLE "GradeSubjectExclusion" (
    "schoolId" INTEGER NOT NULL,
    "grade" TEXT NOT NULL,
    "subjectId" INTEGER NOT NULL,

    PRIMARY KEY ("schoolId", "grade", "subjectId"),
    CONSTRAINT "GradeSubjectExclusion_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GradeSubjectExclusion_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Answer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "submissionId" INTEGER NOT NULL,
    "questionId" INTEGER NOT NULL,
    "subjectId" INTEGER NOT NULL,
    "teacherId" INTEGER,
    "score" INTEGER NOT NULL,
    "maxScore" INTEGER NOT NULL,
    CONSTRAINT "Answer_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Answer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question" ("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "Answer_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Answer_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher" ("id") ON DELETE NO ACTION ON UPDATE CASCADE
);
INSERT INTO "new_Answer" ("id", "maxScore", "questionId", "score", "subjectId", "submissionId", "teacherId") SELECT "id", "maxScore", "questionId", "score", "subjectId", "submissionId", "teacherId" FROM "Answer";
DROP TABLE "Answer";
ALTER TABLE "new_Answer" RENAME TO "Answer";
CREATE INDEX "Answer_teacherId_idx" ON "Answer"("teacherId");
CREATE UNIQUE INDEX "Answer_submissionId_questionId_subjectId_key" ON "Answer"("submissionId", "questionId", "subjectId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

