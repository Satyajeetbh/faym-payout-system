-- DropIndex
DROP INDEX "Sale_status_idx";

-- DropIndex
DROP INDEX "Sale_userId_idx";

-- DropIndex
DROP INDEX "User_username_idx";

-- CreateIndex
CREATE INDEX "Sale_userId_status_idx" ON "Sale"("userId", "status");
