import { Socket } from 'node:net';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';
import type { Contract } from './contract.d.ts';
import contractJson from './contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

const SILENT_AFTER_MS = 5_000;

// Closes a connection the database stops answering on. pg's own query_timeout
// puts it back in the pool, where it fails every later query.
function openSocket() {
  const socket = new Socket();
  return socket.setTimeout(SILENT_AFTER_MS, () =>
    socket.destroy(new Error(`Postgres sent nothing for ${SILENT_AFTER_MS} ms`)),
  );
}

// `servername` is the name on the certificate, when it differs from the URL's host.
export function createPool(connectionString: string, servername?: string) {
  const ca = process.env['DATABASE_CA_CERT'];
  const pool = new Pool({
    connectionString,
    // Checks the server's certificate and hostname. An sslmode in the URL would override it.
    ssl: ca ? { ca, servername } : undefined,
    stream: openSocket,
    // Vercel can run many instances at once, and Supabase accepts 200 connections.
    max: 5,
    connectionTimeoutMillis: 20_000,
    // Lower than SILENT_AFTER_MS, so only a busy connection can go silent.
    idleTimeoutMillis: 4_000,
    // db.close() doesn't end a pool we made, so let scripts exit.
    allowExitOnIdle: true,
  });
  // Idle timers stop while a Vercel instance is suspended. Does nothing elsewhere.
  attachDatabasePool(pool);
  return pool;
}

export function createDb(connectionString = process.env['DATABASE_URL'], servername?: string) {
  return postgres({
    contract,
    pg: connectionString ? createPool(connectionString, servername) : undefined,
  });
}

const globalForDb = globalThis as unknown as {
  __missingEventDb?: ReturnType<typeof createDb>;
};

export const db = globalForDb.__missingEventDb ?? createDb();

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__missingEventDb = db;
}
