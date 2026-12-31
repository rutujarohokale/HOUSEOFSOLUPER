-- CreateTable
CREATE TABLE "ClubNotification" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "message" TEXT NOT NULL,
    "priority" VARCHAR(24) NOT NULL DEFAULT 'INFO',
    "reminderAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClubNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserNotificationRead" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserNotificationRead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserNotificationSetting" (
    "userId" TEXT NOT NULL,
    "remindersEnabled" BOOLEAN NOT NULL DEFAULT true,
    "urgentOnly" BOOLEAN NOT NULL DEFAULT false,
    "reminderLeadHours" INTEGER NOT NULL DEFAULT 24,
    "digestMode" VARCHAR(24) NOT NULL DEFAULT 'realtime',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserNotificationSetting_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "ClubForm" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "fields" JSONB NOT NULL DEFAULT '[]',
    "googleFormActionUrl" VARCHAR(500),
    "googleWebhookUrl" VARCHAR(500),
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClubForm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubFormVisit" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "firstVisitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastVisitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "visitCount" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ClubFormVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubFormResponse" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "syncedToGoogle" BOOLEAN NOT NULL DEFAULT false,
    "googleSyncNote" VARCHAR(240),
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClubFormResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscussionMessage" (
    "id" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "category" VARCHAR(40) NOT NULL DEFAULT 'General',
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscussionMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClubNotification_isActive_createdAt_idx" ON "ClubNotification"("isActive", "createdAt");
CREATE INDEX "ClubNotification_reminderAt_idx" ON "ClubNotification"("reminderAt");
CREATE UNIQUE INDEX "UserNotificationRead_notificationId_userId_key" ON "UserNotificationRead"("notificationId", "userId");
CREATE INDEX "UserNotificationRead_userId_idx" ON "UserNotificationRead"("userId");
CREATE UNIQUE INDEX "ClubForm_notificationId_key" ON "ClubForm"("notificationId");
CREATE INDEX "ClubForm_createdByUserId_idx" ON "ClubForm"("createdByUserId");
CREATE UNIQUE INDEX "ClubFormVisit_formId_userId_key" ON "ClubFormVisit"("formId", "userId");
CREATE INDEX "ClubFormVisit_formId_idx" ON "ClubFormVisit"("formId");
CREATE UNIQUE INDEX "ClubFormResponse_formId_userId_key" ON "ClubFormResponse"("formId", "userId");
CREATE INDEX "ClubFormResponse_formId_idx" ON "ClubFormResponse"("formId");
CREATE INDEX "DiscussionMessage_isDeleted_createdAt_idx" ON "DiscussionMessage"("isDeleted", "createdAt");

-- AddForeignKey
ALTER TABLE "ClubNotification" ADD CONSTRAINT "ClubNotification_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserNotificationRead" ADD CONSTRAINT "UserNotificationRead_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "ClubNotification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserNotificationRead" ADD CONSTRAINT "UserNotificationRead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserNotificationSetting" ADD CONSTRAINT "UserNotificationSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubForm" ADD CONSTRAINT "ClubForm_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "ClubNotification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubForm" ADD CONSTRAINT "ClubForm_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubFormVisit" ADD CONSTRAINT "ClubFormVisit_formId_fkey" FOREIGN KEY ("formId") REFERENCES "ClubForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubFormVisit" ADD CONSTRAINT "ClubFormVisit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubFormResponse" ADD CONSTRAINT "ClubFormResponse_formId_fkey" FOREIGN KEY ("formId") REFERENCES "ClubForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClubFormResponse" ADD CONSTRAINT "ClubFormResponse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DiscussionMessage" ADD CONSTRAINT "DiscussionMessage_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
