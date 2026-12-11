import { describe, expect, it } from 'vitest';
import { confirmationMail } from '../../src/rules/confirmation-mail.ts';

describe('[S15] [S8] [S-02.03.01/2] [S-02.03.01/3] [S-02.03.01/4] the confirmation mail', () => {
  const facts = { name: 'Anna Berg', title: 'Writing clear emails', date: '2026-12-17', start: '10:00', room: 'Room 2',
    siteUrl: 'https://seminars.example.org', token: 'A'.repeat(43) };

  it('has legacy\'s subject and body, line by line, with the link joined by one slash', () => {
    const m = confirmationMail(facts);
    expect(m.subject).toBe('Your place at: Writing clear emails');
    expect(m.text.split('\n')).toEqual([
      'Dear Anna Berg,',
      '',
      'Thank you for signing up. Your place is booked:',
      '',
      '  Writing clear emails',
      '  Thursday 17 December 2026 at 10:00',
      '  Room 2',
      '',
      'If you can no longer come, please cancel so that someone else can have the place:',
      `https://seminars.example.org/cancel/${'A'.repeat(43)}`,
      '',
      'Staff Development',
      '',
    ]);
  });

  it('a site address with a path keeps it, still with one slash before /cancel', () => {
    expect(confirmationMail({ ...facts, siteUrl: 'https://example.org/seminars' }).text)
      .toContain(`\nhttps://example.org/seminars/cancel/${'A'.repeat(43)}\n`);
  });
});
