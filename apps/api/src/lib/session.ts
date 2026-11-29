import type { Context } from 'hono';
import type { AppContext, SessionUser } from '../types';
import { fail } from './http';

export function requireUser(c: Context<AppContext>): SessionUser {
  const user = c.var.user;
  return user ?? fail(401, 'Sign in to continue.', 'unauthorized');
}
