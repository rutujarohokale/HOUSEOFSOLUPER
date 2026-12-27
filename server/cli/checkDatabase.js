import 'dotenv/config';
import process from 'node:process';
import { PrismaClient } from '@prisma/client';
import { withConnectionTimeouts } from '../config/env.js';

const databaseUrl = (process.env.DATABASE_URL || '').trim();
const directUrl = (process.env.DIRECT_URL || '').trim();

function fail(message) {
  console.error(`Database preflight failed: ${message}`);
  process.exitCode = 1;
}

function isMissingOrPlaceholder(value) {
  return !value || /postgresql:\/\/USER:PASSWORD@/i.test(value);
}

async function checkConnection(label, url) {
  const effectiveUrl = withConnectionTimeouts(url);
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const prisma = new PrismaClient({
      datasources: { db: { url: effectiveUrl } },
    });
    try {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      const code = error?.code || error?.errorCode;
      const isTransient = !code || code === 'P1001' || code === 'P1017';
      if (attempt === 1 && isTransient) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }

      if (code === 'P1000') {
        fail(
          `PostgreSQL rejected the configured credentials for ${label}. Verify the role/password and update .env.`,
        );
      } else if (code === 'P1001') {
        fail(
          `${label} host is not reachable. Confirm the database is active (e.g. Neon branch or local PostgreSQL) and check host/port/sslmode.`,
        );
      } else if (code === 'P1017') {
        fail(
          `${label} connection closed unexpectedly. Retry after confirming the database compute is awake.`,
        );
      } else {
        fail(
          `The ${label} connection could not be verified. Check the database service, .env URLs, and network/SSL settings.`,
        );
      }
      return false;
    } finally {
      await prisma.$disconnect();
    }
  }
  return false;
}

if (isMissingOrPlaceholder(databaseUrl)) {
  fail('DATABASE_URL is missing or still contains the example placeholder. Update .env without committing it.');
} else if (isMissingOrPlaceholder(directUrl)) {
  fail(
    'DIRECT_URL is missing or still contains the example placeholder. Set DIRECT_URL in .env for Prisma migrations.',
  );
} else {
  const pooledOk = await checkConnection('DATABASE_URL', databaseUrl);
  if (pooledOk) {
    const directOk =
      directUrl === databaseUrl ? true : await checkConnection('DIRECT_URL', directUrl);
    if (directOk) {
      console.log(
        'Database preflight passed: PostgreSQL is reachable and both DATABASE_URL and DIRECT_URL credentials work.',
      );
    }
  }
}
