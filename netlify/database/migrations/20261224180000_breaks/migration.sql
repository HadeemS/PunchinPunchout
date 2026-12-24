-- CreateTable
CREATE TABLE "Break" (
    "id" TEXT NOT NULL,
    "timeEntryId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Break_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Break_timeEntryId_startAt_idx" ON "Break"("timeEntryId", "startAt");

-- AddForeignKey
ALTER TABLE "Break" ADD CONSTRAINT "Break_timeEntryId_fkey" FOREIGN KEY ("timeEntryId") REFERENCES "TimeEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Close ghost shifts left by the old double-punch bug: a still-open shift that
-- started within 10 seconds of another shift for the same person. They become
-- zero-length (no rows are deleted) and carry a note so admins can see them.
UPDATE "TimeEntry" AS ghost
SET "clockOut" = ghost."clockIn",
    "editNote" = 'Duplicate punch closed automatically',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE ghost."clockOut" IS NULL
  AND EXISTS (
    SELECT 1
    FROM "TimeEntry" AS twin
    WHERE twin."userId" = ghost."userId"
      AND twin."id" <> ghost."id"
      AND ABS(EXTRACT(EPOCH FROM (twin."clockIn" - ghost."clockIn"))) <= 10
      AND (
        twin."clockOut" > twin."clockIn"
        OR (
          twin."clockOut" IS NULL
          AND (twin."clockIn", twin."id") < (ghost."clockIn", ghost."id")
        )
      )
  );
