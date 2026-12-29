-- CreateTable
CREATE TABLE "SoluperProfile" (
    "id" INTEGER NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "userId" TEXT,
    "name" VARCHAR(80) NOT NULL,
    "role" VARCHAR(120) NOT NULL,
    "category" VARCHAR(64) NOT NULL,
    "status" VARCHAR(24) NOT NULL,
    "roleGroup" VARCHAR(32),
    "image" VARCHAR(500) NOT NULL,
    "bio" TEXT NOT NULL,
    "location" VARCHAR(120) NOT NULL,
    "joined" VARCHAR(64) NOT NULL,
    "commits" INTEGER NOT NULL DEFAULT 0,
    "projects" INTEGER NOT NULL DEFAULT 0,
    "skills" JSONB NOT NULL DEFAULT '[]',
    "social" JSONB NOT NULL DEFAULT '{}',
    "gradient" VARCHAR(120) NOT NULL,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "personalAchievements" JSONB NOT NULL DEFAULT '[]',
    "photoData" BYTEA,
    "photoMimeType" VARCHAR(32),
    "photoUpdatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SoluperProfile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SoluperProfile_userId_key" ON "SoluperProfile"("userId");

-- CreateIndex
CREATE INDEX "SoluperProfile_orderIndex_idx" ON "SoluperProfile"("orderIndex");

-- CreateIndex
CREATE INDEX "SoluperProfile_status_idx" ON "SoluperProfile"("status");

-- AddForeignKey
ALTER TABLE "SoluperProfile" ADD CONSTRAINT "SoluperProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
