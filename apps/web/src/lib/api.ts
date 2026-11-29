/**
 * One door to the Lob API. Same origin in dev (Vite proxies /api) and in
 * production (the Worker serves the app), so cookies ride along.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type ApiInit = Omit<RequestInit, 'body'> & { body?: unknown };

export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { body, headers, ...rest } = init;
  const hasBody = body !== undefined;
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: 'include',
      ...rest,
      method: rest.method ?? (hasBody ? 'POST' : 'GET'),
      headers: {
        Accept: 'application/json',
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: hasBody ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Could not reach Lob. Check your connection and try again.', 'network');
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const payload = (data ?? {}) as { error?: unknown; code?: unknown; message?: unknown };
    const message =
      typeof payload.error === 'string'
        ? payload.error
        : typeof payload.message === 'string'
          ? payload.message
          : res.status === 401
            ? 'Sign in to continue.'
            : 'Something went wrong. Try again.';
    const code = typeof payload.code === 'string' ? payload.code : null;
    throw new ApiError(res.status, message, code);
  }
  return data as T;
}

export function isApiError(error: unknown, code?: string): error is ApiError {
  if (!(error instanceof ApiError)) return false;
  return code === undefined || error.code === code;
}

/**
 * Plain words for the API's error codes. Anything without a code falls back
 * to the server's own message, then to a generic line.
 */
const MESSAGES: Record<string, string> = {
  slot_taken: 'Someone just booked that time. Pick another one.',
  full: 'Every seat in this game has just been taken.',
  level: 'This match is for players at another level.',
  already_joined: 'You already have a seat in this game.',
  too_late: 'It is too late to cancel online. Message the club if plans change.',
  plan_limit: 'Your plan has no room for more courts. Change plan in Billing to add one.',
  payments_not_configured: 'This club has not set up online payments yet. Book with the club directly.',
  club_inactive: 'This club is not taking online bookings right now.',
  rate_limited: 'Too many tries in a short time. Wait a minute, then try again.',
  already_held: 'You already have a court held and waiting for payment. Pay for it or let it lapse first.',
  too_many_holds: 'You have too many unpaid bookings open. Pay for one or let them lapse, then try again.',
  invalid_split: 'That number of players does not fit this court. Pick another split.',
  expired: 'This seat’s hold ran out before it was paid. Book or join again.',
  owner_only: 'Only the club’s owner can change this.',
  not_due: 'This refund is already marked as sent.',
  zero_amount: 'There is nothing to pay.',
  invalid: 'Check the details and try again.',
  too_far: 'That date is further ahead than this club takes bookings.',
  past: 'That game has already started or finished.',
  closed: 'That time is outside the club’s opening hours.',
  payment_provider: 'The payment page could not be opened. Try again in a moment.',
  network: 'Could not reach Lob. Check your connection and try again.',
  unauthorized: 'Sign in to continue.',
  forbidden: 'You do not have access to this.',
};

const GENERIC = 'Something went wrong. Try again.';

export function errorMessage(error: unknown, overrides: Partial<Record<string, string>> = {}): string {
  if (error instanceof ApiError) {
    const code = error.code ?? (error.status === 429 ? 'rate_limited' : null);
    if (code) {
      const text = overrides[code] ?? MESSAGES[code];
      if (text) return text;
    }
    if (error.status >= 500) return 'Something went wrong on our side. Try again in a moment.';
    if (error.message) return error.message;
    return GENERIC;
  }
  if (error instanceof Error && error.message) return error.message;
  return GENERIC;
}
