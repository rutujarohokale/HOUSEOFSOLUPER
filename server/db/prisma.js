import { PrismaClient } from '@prisma/client';
import { env, withConnectionTimeouts } from '../config/env.js';

const globalForPrisma = globalThis;
const runtimeDatabaseUrl = withConnectionTimeouts(env.databaseUrl);

export const prisma =
  globalForPrisma.__soluperPrisma ??
  new PrismaClient({
    ...(runtimeDatabaseUrl ? { datasourceUrl: runtimeDatabaseUrl } : {}),
    log: env.isProduction ? ['error'] : ['warn', 'error'],
  });

if (!env.isProduction) {
  globalForPrisma.__soluperPrisma = prisma;
}
