-- DropForeignKey
ALTER TABLE "TimetableSlot" DROP CONSTRAINT "TimetableSlot_courseId_fkey";

-- DropForeignKey
ALTER TABLE "TimetableSlot" DROP CONSTRAINT "TimetableSlot_userId_fkey";

-- AlterTable
ALTER TABLE "Course" DROP COLUMN "note",
DROP COLUMN "officeHours",
DROP COLUMN "sortOrder",
DROP COLUMN "teacher";

-- DropTable
DROP TABLE "TimetableSlot";

