import { readFileSync } from 'node:fs';
import nodemailer from 'nodemailer';
import type { ServerConfig } from '../config.ts';

// Sending mail (DR-07, statement S15): Nodemailer over SMTP. By default the connection must be upgraded with STARTTLS,
// with a certificate the system (or SMTP_TLS_CA_FILE) trusts, and must authenticate; a weaker level is used only when
// the configuration names it: `starttls` (no authentication, for a relay that offers none) or `none` (a local mail
// catcher). A failed upgrade never falls back to clear text. Each send has an overall deadline; nothing is retried.
// The transport's own logging stays off, so no address, token or credential reaches a log through it (S18).

export const SEND_DEADLINE_MS = 15_000;

export type OutgoingMail = { from: string; to: string; subject: string; text: string };
/** `sent` only when the relay accepted the message within the deadline; `failed` in every other case. */
export type SendResult = 'sent' | 'failed';
export type Mailer = { send(mail: OutgoingMail): Promise<SendResult> };
export type RelayCheck = {
  /**
   * Whether the relay can be used as a booking's mail would use it: connect, greet, upgrade and authenticate as the
   * configuration demands, then quit, within `withinMs` (QR-16). Never throws.
   */
  check(withinMs: number): Promise<boolean>;
};

export function createMailer(mail: ServerConfig['mail'], opts: { deadlineMs?: number } = {}): Mailer & RelayCheck {
  const deadlineMs = opts.deadlineMs ?? SEND_DEADLINE_MS;
  const transport = nodemailer.createTransport({
    host: mail.host,
    port: mail.port,
    secure: false,
    requireTLS: mail.security !== 'none',
    ignoreTLS: mail.security === 'none',
    // With credentials, authenticate even when the relay does not advertise AUTH, so that a relay which cannot
    // authenticate refuses the send instead of taking the mail unauthenticated.
    ...(mail.auth ? { auth: { user: mail.auth.user, pass: mail.auth.pass }, forceAuth: true } : {}),
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2', ...(mail.tlsCaFile ? { ca: readFileSync(mail.tlsCaFile) } : {}) },
    connectionTimeout: deadlineMs, greetingTimeout: deadlineMs, socketTimeout: deadlineMs,
    logger: false, debug: false,
  });

  return {
    async check(withinMs) {
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), withinMs); });
      try {
        return await Promise.race([transport.verify().then(() => true, (e: unknown) => {
          console.error(`mail: the relay check failed (${(e as { code?: string }).code ?? (e as Error).name})`);
          return false;
        }), late]);
      } finally {
        clearTimeout(timer);
      }
    },
    async send(m) {
      const sending = transport.sendMail({ from: m.from, to: m.to, subject: m.subject, text: m.text, textEncoding: 'quoted-printable' });
      let timer: NodeJS.Timeout | undefined;
      const deadline = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), deadlineMs); });
      try {
        const outcome = await Promise.race([sending.then(() => 'sent' as const), deadline]);
        if (outcome === 'late') {
          // Reported as not sent; if the relay accepts it after all, say so in the log (DR-07).
          sending.then(() => console.error('mail: a message was accepted after the deadline'), () => {});
          console.error('mail: not sent (no answer within the deadline)');
          return 'failed';
        }
        return 'sent';
      } catch (e) {
        const code = (e as { code?: string }).code ?? (e as Error).name;
        console.error(`mail: not sent (${code})`);
        return 'failed';
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
