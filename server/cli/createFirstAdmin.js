import 'dotenv/config';
import process from 'node:process';
import { prisma } from '../db/prisma.js';
import { hashPassword } from '../lib/password.js';
import {
  validateDisplayName,
  validatePasswordStrength,
  validateUsername,
} from '../lib/validation.js';

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('Error: DATABASE_URL environment variable is required.');
    process.exitCode = 1;
    return;
  }

  const rawUsername = process.env.ADMIN_USERNAME;
  const rawPassword = process.env.ADMIN_PASSWORD;
  const rawDisplayName = process.env.ADMIN_DISPLAY_NAME;
  const requestedRole =
    process.argv.includes('--superadmin') ||
    (process.env.ADMIN_ROLE || '').trim().toUpperCase() === 'SUPERADMIN'
      ? 'SUPERADMIN'
      : 'ADMIN';

  const usernameResult = validateUsername(rawUsername);
  if (!usernameResult.valid) {
    console.error(`Invalid ADMIN_USERNAME: ${usernameResult.error}`);
    process.exitCode = 1;
    return;
  }

  const displayNameResult = validateDisplayName(rawDisplayName);
  if (!displayNameResult.valid) {
    console.error(`Invalid ADMIN_DISPLAY_NAME: ${displayNameResult.error}`);
    process.exitCode = 1;
    return;
  }

  const passwordResult = validatePasswordStrength(rawPassword, usernameResult.username);
  if (!passwordResult.valid) {
    console.error(`Invalid ADMIN_PASSWORD: ${passwordResult.error}`);
    process.exitCode = 1;
    return;
  }

  const passwordHash = await hashPassword(rawPassword);

  const outcome = await prisma.$transaction(
    async (tx) => {
      const existingRoleHolder = await tx.user.findFirst({
        where: { role: requestedRole },
        select: { id: true, username: true },
      });

      if (existingRoleHolder) {
        return { status: 'role_exists', role: requestedRole, username: existingRoleHolder.username };
      }

      const existingUser = await tx.user.findUnique({
        where: { username: usernameResult.username },
        select: { id: true },
      });

      if (existingUser) {
        return { status: 'username_taken', username: usernameResult.username };
      }

      const created = await tx.user.create({
        data: {
          username: usernameResult.username,
          displayName: displayNameResult.displayName,
          passwordHash,
          role: requestedRole,
          isActive: true,
        },
        select: {
          id: true,
          username: true,
          displayName: true,
          role: true,
          createdAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: null,
          actorRole: 'SYSTEM',
          action:
            requestedRole === 'SUPERADMIN'
              ? 'BOOTSTRAP_SUPERADMIN_CREATED'
              : 'BOOTSTRAP_ADMIN_CREATED',
          targetUserId: created.id,
          entityType: 'USER',
          entityId: created.id,
          afterState: { username: created.username, role: created.role },
          metadata: {
            username: created.username,
            role: created.role,
            source: 'cli',
          },
        },
      });

      return { status: 'created', user: created };
    },
    { isolationLevel: 'Serializable' },
  );

  if (outcome.status === 'role_exists') {
    console.error(
      `Refusing to create ${outcome.role}: an account ("${outcome.username}") already exists.`,
    );
    process.exitCode = 1;
    return;
  }

  if (outcome.status === 'username_taken') {
    console.error(
      `Refusing to create ${requestedRole}: username "${outcome.username}" is already in use.`,
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    `Created initial ${outcome.user.role} user "${outcome.user.username}" (id: ${outcome.user.id}).`,
  );
}

main()
  .catch((err) => {
    console.error('Failed to bootstrap initial admin:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
