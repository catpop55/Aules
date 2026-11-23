-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "note" TEXT,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;
