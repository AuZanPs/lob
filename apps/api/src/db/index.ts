/**
 * D1 through Drizzle. D1 has no interactive transactions, so writes that must
 * land together go through `db.batch([...])`, which runs atomically.
 */
import type { BatchItem } from 'drizzle-orm/batch';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

export const createDb = (d1: D1Database) => drizzle(d1, { schema });
export type Db = ReturnType<typeof createDb>;
export type Write = BatchItem<'sqlite'>;

/** SQLite reports a unique violation only in the message, and D1 wraps it. */
export function isUniqueViolation(err: unknown, columns?: string): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth += 1) {
    const { message } = current as { message?: unknown };
    if (
      typeof message === 'string' &&
      message.includes('UNIQUE constraint failed') &&
      (!columns || message.includes(columns))
    ) {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

export { schema };
