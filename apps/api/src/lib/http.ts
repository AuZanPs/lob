import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

/** An error the client can act on: `{ error, code }` with a status. */
export class ApiFailure extends HTTPException {
  constructor(
    status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 502 | 503,
    message: string,
    readonly code?: string,
  ) {
    super(status, { message });
  }
}

export const fail = (
  status: ConstructorParameters<typeof ApiFailure>[0],
  message: string,
  code?: string,
): never => {
  throw new ApiFailure(status, message, code);
};

export async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return fail(400, 'Send a JSON body.', 'bad_json');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first?.path.length ? `${first.path.join('.')}: ` : '';
    return fail(422, `${where}${first?.message ?? 'Invalid input'}`, 'invalid');
  }
  return parsed.data;
}
