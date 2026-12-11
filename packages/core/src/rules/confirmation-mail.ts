import { longDate } from './dates.ts';

// The confirmation mail's text (statement S15; S-02.03.01/2-4, `required`, kept exactly): legacy's subject and body,
// line by line; the cancel link is the configured site address joined to /cancel/{token} with one slash (S8).

export type ConfirmationFacts = {
  /** The name copied onto the booking when it was made. */
  name: string;
  title: string;
  date: string;
  start: string | null;
  room: string | null;
  siteUrl: string;
  token: string;
};

export function cancelLink(siteUrl: string, token: string): string {
  return `${siteUrl}/cancel/${token}`;
}

export function confirmationMail(f: ConfirmationFacts): { subject: string; text: string } {
  return {
    subject: `Your place at: ${f.title}`,
    text: [
      `Dear ${f.name},`,
      '',
      'Thank you for signing up. Your place is booked:',
      '',
      `  ${f.title}`,
      `  ${longDate(f.date)} at ${f.start ?? ''}`,
      `  ${f.room ?? ''}`,
      '',
      'If you can no longer come, please cancel so that someone else can have the place:',
      cancelLink(f.siteUrl, f.token),
      '',
      'Staff Development',
      '',
    ].join('\n'),
  };
}
