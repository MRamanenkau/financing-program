-- DropForeignKey
ALTER TABLE "Todo" DROP CONSTRAINT IF EXISTS "Todo_userId_fkey";

-- DropIndex
DROP INDEX IF EXISTS "Todo_userId_createdAt_idx";

-- DropIndex
DROP INDEX IF EXISTS "Todo_userId_completed_createdAt_idx";

-- DropIndex
DROP INDEX IF EXISTS "Todo_userId_title_idx";

-- DropTable
DROP TABLE IF EXISTS "Todo";
