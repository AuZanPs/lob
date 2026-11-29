import { describe, expect, it, vi } from 'vitest';
import { composeMail, mailConfigured, sendMail, sender } from '../../src/lib/email';

describe('mail', () => {
  it('is configured only with both the binding and a sender', () => {
    const EMAIL = { send: vi.fn() } as unknown as SendEmail;
    expect(mailConfigured({ APP_URL: 'https://x', EMAIL })).toBe(false);
    expect(mailConfigured({ APP_URL: 'https://x', EMAIL_FROM: 'a@b.c' })).toBe(false);
    expect(mailConfigured({ APP_URL: 'https://x', EMAIL, EMAIL_FROM: 'a@b.c' })).toBe(true);
  });

  it('reads a named sender', () => {
    expect(sender('Lob <hello@mail.lob.example>')).toEqual({ name: 'Lob', email: 'hello@mail.lob.example' });
    expect(sender('"Lob Courts" <hi@x.id>')).toEqual({ name: 'Lob Courts', email: 'hi@x.id' });
    expect(sender('hello@x.id')).toBe('hello@x.id');
  });

  it('escapes what goes into the HTML part', () => {
    const { text, html } = composeMail({
      heading: 'Hi <Rina>',
      lines: ['A & B'],
      action: { label: 'Go', url: 'https://x.id/a?b=1&c="2"' },
    });
    expect(html).toContain('Hi &lt;Rina&gt;');
    expect(html).toContain('A &amp; B');
    expect(html).toContain('href="https://x.id/a?b=1&amp;c=&quot;2&quot;"');
    expect(text).toContain('Go: https://x.id/a?b=1&c="2"');
    expect(text.trim().endsWith('Lob')).toBe(true);
  });

  it('sends through the binding', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: '1' });
    await sendMail(
      { APP_URL: 'https://lob.example', EMAIL: { send } as unknown as SendEmail, EMAIL_FROM: 'Lob <hi@lob.example>' },
      { to: 'rina@example.com', subject: 'S', text: 't', html: 'h' },
    );
    expect(send).toHaveBeenCalledWith({
      from: { name: 'Lob', email: 'hi@lob.example' },
      to: 'rina@example.com',
      subject: 'S',
      text: 't',
      html: 'h',
    });
  });

  it('reports a failed send by code only', async () => {
    const send = vi.fn().mockRejectedValue(Object.assign(new Error('rejected rina@example.com'), { code: 'E_SENDER_NOT_VERIFIED' }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(
      sendMail(
        { APP_URL: 'https://lob.example', EMAIL: { send } as unknown as SendEmail, EMAIL_FROM: 'hi@lob.example' },
        { to: 'rina@example.com', subject: 'S', text: 't', html: 'h' },
      ),
    ).rejects.toThrow('email_send_failed:E_SENDER_NOT_VERIFIED');
    expect(JSON.stringify(log.mock.calls)).not.toContain('rina@example.com');
    log.mockRestore();
  });

  it('prints the message locally when mail is not configured', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await sendMail({ APP_URL: 'http://localhost:5173' }, { to: 'a@b.c', subject: 'S', text: 'link', html: '' });
    expect(log.mock.calls[0]?.[0]).toContain('link');
    log.mockRestore();
  });
});
