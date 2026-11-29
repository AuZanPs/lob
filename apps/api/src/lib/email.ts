/**
 * Account mail (verification and password reset) through Cloudflare Email
 * Service's `send_email` binding, so there is no provider key to keep.
 *
 * Mail is configured only when both the `EMAIL` binding and `EMAIL_FROM` are
 * set. Without them a local Worker prints the message to the console so the
 * link can be followed, and any other deployment logs that it could not send
 * (never the address or the link, which is a live credential).
 */
import type { Bindings } from '../types';

export type MailEnv = Pick<Bindings, 'EMAIL' | 'EMAIL_FROM' | 'APP_URL'>;

export type Mail = { to: string; subject: string; text: string; html: string };

export function mailConfigured(env: MailEnv): boolean {
  return Boolean(env.EMAIL && env.EMAIL_FROM);
}

/** `Lob <hello@…>` becomes a named sender; a bare address passes through. */
export function sender(from: string): string | EmailAddress {
  const [, name, email] = /^(.+?)\s*<([^<>]+)>$/.exec(from.trim()) ?? [];
  return name && email ? { name: name.replace(/^"|"$/g, ''), email } : from.trim();
}

/** The binding throws with a string `code`; only that is kept, as the message can quote the address. */
function errorCode(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' && code ? code : 'unknown_error';
}

export async function sendMail(env: MailEnv, mail: Mail): Promise<void> {
  const { EMAIL, EMAIL_FROM } = env;
  if (!EMAIL || !EMAIL_FROM) {
    if (env.APP_URL.startsWith('http://localhost')) {
      console.log(`[mail] to=${mail.to} subject=${mail.subject}\n${mail.text}`);
    } else {
      console.error('mail not configured; dropped', mail.subject);
    }
    return;
  }
  const failure = await EMAIL.send({
    from: sender(EMAIL_FROM),
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  }).then(() => null, errorCode);
  if (failure) {
    console.error('mail send failed', failure);
    throw new Error(`email_send_failed:${failure}`);
  }
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * One plain layout for every message: a heading, a line or two, one button.
 * The text part carries the same words for clients that do not render HTML.
 */
export function composeMail(input: {
  heading: string;
  lines: string[];
  action: { label: string; url: string };
  footer?: string;
}): { text: string; html: string } {
  const footer = input.footer ?? 'If you did not ask for this, you can ignore this email.';
  const text = [input.heading, '', ...input.lines, '', `${input.action.label}: ${input.action.url}`, '', footer, '', 'Lob'].join(
    '\n',
  );
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4ef;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#14181a">
<div style="max-width:480px;margin:0 auto;padding:40px 24px">
<p style="font-weight:800;font-size:20px;letter-spacing:-.02em;margin:0 0 28px">Lob</p>
<h1 style="font-weight:700;font-size:26px;line-height:1.2;margin:0 0 16px">${escapeHtml(input.heading)}</h1>
${input.lines.map((line) => `<p style="font-size:16px;line-height:1.55;margin:0 0 12px">${escapeHtml(line)}</p>`).join('\n')}
<p style="margin:28px 0"><a href="${escapeHtml(input.action.url)}" style="display:inline-block;background:#14181a;color:#f4f4ef;text-decoration:none;font-weight:600;font-size:15px;line-height:1;padding:14px 22px;border-radius:999px">${escapeHtml(input.action.label)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#5f6668;margin:0">${escapeHtml(footer)}</p>
</div></body></html>`;
  return { text, html };
}
