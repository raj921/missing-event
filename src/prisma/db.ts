import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './contract.d.ts';
import contractJson from './contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

export function createDb() {
  return postgres({
    contract,
    url: process.env['DATABASE_URL'],
  });
}

const globalForDb = globalThis as unknown as {
  __missingEventDb?: ReturnType<typeof createDb>;
};

export const db = globalForDb.__missingEventDb ?? createDb();

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__missingEventDb = db;
}
