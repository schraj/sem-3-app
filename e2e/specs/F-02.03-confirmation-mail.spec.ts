import { test, expect, uniq } from '../fixtures.ts';
import type { CancelPage, Driver, Mail, Person, Seminar } from '../drivers/driver.ts';
import { day, longDate } from '../dates.ts';

// F-02.03: the confirmation mail. Its body is compared line by line except the line with the cancel link, whose form
// differs on purpose (AC-1, B-01, B-09 in docs/differences.md); that line is held by following it, which must open
// the cancel page of the same booking. A failed mail (S-02.03.03, O-4) and the link under a forged Host (O-10) are
// one-side-only.

async function bookAndRead(driver: Driver, dietary = ''): Promise<{ p: Person; s: Seminar; mail: Mail }> {
  const s = await driver.givenSeminar({ title: uniq('Mail'), date: day(11), start: '09:45', room: uniq('Room') });
  const p = await driver.loginAs('member of staff');
  await driver.openBookingPage(s);
  await driver.book(dietary);
  const mails = await driver.mailsTo(p.email, 1);
  expect(mails).toHaveLength(1);
  return { p, s, mail: mails[0]! };
}

test.describe('[S-02.03.01] Confirmation mail', () => {
  test('[S-02.03.01/1] the mail goes to the bare address, from the site\'s sender, as plain text', async ({ driver }) => {
    const { p, mail } = await bookAndRead(driver);
    expect(mail.to).toEqual([{ name: '', address: p.email }]);
    expect([mail.fromName, mail.fromAddress]).toEqual(['Staff Development', 'staffdev@example.org']);
    expect(mail.contentType).toBe('text/plain');
    expect(mail.hasHtml).toBe(false);
  });

  test('[S-02.03.01/2] the subject is "Your place at: {title}"', async ({ driver }) => {
    const { s, mail } = await bookAndRead(driver);
    expect(mail.subject).toBe(`Your place at: ${s.title}`);
  });

  test('[S-02.03.01/3] [S-02.03.01/4] the body is exactly the agreed text, with the name at the time of booking and the fixed closing', async ({ driver }) => {
    const { p, s, mail } = await bookAndRead(driver);
    const linkLine = 9;
    expect(mail.lines[linkLine]).toBe(mail.link);
    expect(mail.lines.filter((_, i) => i !== linkLine)).toEqual([
      `Dear ${p.name},`,
      '',
      'Thank you for signing up. Your place is booked:',
      '',
      `  ${s.title}`,
      `  ${longDate(s.date)} at 09:45`,
      `  ${s.room}`,
      '',
      'If you can no longer come, please cancel so that someone else can have the place:',
      '',
      'Staff Development',
    ]);
  });

  test('[S-02.03.01/5] the dietary needs are not in the mail', async ({ driver }) => {
    const dietary = uniq('no-nuts');
    const { mail } = await bookAndRead(driver, dietary);
    expect(mail.lines.some((l) => l.includes(dietary))).toBe(false);
  });
});

test.describe('[S-02.03.02] Cancel link in the mail', () => {
  test('[S-02.03.02/2] [QR-08] the link starts with the site\'s address', async ({ driver, baseURL }) => {
    const { mail } = await bookAndRead(driver);
    expect(mail.link!.startsWith(`${new URL(baseURL!).origin}/`)).toBe(true);
  });

  test('[S-02.03.02/1] the link opens the cancel page of this booking', async ({ driver }) => {
    const { p, s, mail } = await bookAndRead(driver);
    const page = await driver.openLink(mail.link!) as CancelPage;
    expect(page.where).toBe('cancel');
    expect(page.question).toBe(`Cancel the place for ${p.name} at ${s.title} on ${longDate(s.date)} at 09:45?`);
  });
});
