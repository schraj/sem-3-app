import type { Mail } from './driver.ts';

// The mailbox a user reads: the target's mail catcher (Mailpit, on both targets), read through its API as a mail
// program would show the mail. Shared by every driver: the catcher is the same program on both targets.

type Address = { Name: string; Address: string };
type Summary = { ID: string; Created: string };
type Message = { From: Address; To: Address[]; Subject: string; Text: string; HTML: string };

const WAIT_MS = 10_000;
const TICK_MS = 200;

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`mail catcher: ${r.status} for ${url}`);
  return (await r.json()) as T;
}

/** Reads one message as a user's mail program shows it. */
async function readMessage(mailURL: string, id: string, siteURL: string): Promise<Mail> {
  const m = await get<Message>(`${mailURL}/api/v1/message/${id}`);
  const headers = await get<Record<string, string[]>>(`${mailURL}/api/v1/message/${id}/headers`);
  const lines = m.Text.replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  const origin = new URL(siteURL).origin;
  return {
    fromName: m.From.Name,
    fromAddress: m.From.Address,
    to: m.To.map((a) => ({ name: a.Name, address: a.Address })),
    subject: m.Subject,
    contentType: (headers['Content-Type']?.[0] ?? '').split(';')[0]!.trim().toLowerCase(),
    hasHtml: m.HTML.trim() !== '',
    lines,
    link: lines.find((l) => l.startsWith(origin)) ?? null,
  };
}

/** The mails to `address`, oldest first, waiting (at most WAIT_MS) until there are at least `atLeast`. */
export function mailsTo(mailURL: string, siteURL: string, address: string, atLeast = 0): Promise<Mail[]> {
  return search(mailURL, siteURL, `to:"${address}"`, atLeast);
}

/** The mails, to anyone, whose subject or text contains `text`, oldest first; waits as `mailsTo` does. */
export function mailsMentioning(mailURL: string, siteURL: string, text: string, atLeast = 0): Promise<Mail[]> {
  return search(mailURL, siteURL, `"${text}"`, atLeast);
}

/**
 * Every mail to `address` that arrives within the whole window `mailsTo` would wait, oldest first. For a spec whose
 * point is that no mail (or no further mail) is sent: a mail sent after the page answered is seen, as `mailsTo` would
 * see it, and not missed by reading the mailbox at once.
 */
export function mailsToWithinWindow(mailURL: string, siteURL: string, address: string): Promise<Mail[]> {
  return search(mailURL, siteURL, `to:"${address}"`, Infinity);
}

/** Every mail, to anyone, whose subject or text contains `text`, arriving within the whole window; see above. */
export function mailsMentioningWithinWindow(mailURL: string, siteURL: string, text: string): Promise<Mail[]> {
  return search(mailURL, siteURL, `"${text}"`, Infinity);
}

async function search(mailURL: string, siteURL: string, terms: string, atLeast: number): Promise<Mail[]> {
  const query = encodeURIComponent(terms);
  let found: Summary[];
  for (const end = Date.now() + WAIT_MS; ;) {
    found = (await get<{ messages: Summary[] }>(`${mailURL}/api/v1/search?query=${query}&limit=50`)).messages;
    if (found.length >= atLeast || Date.now() > end) break;
    await new Promise((r) => setTimeout(r, TICK_MS));
  }
  found.sort((a, b) => a.Created.localeCompare(b.Created));
  return Promise.all(found.map((s) => readMessage(mailURL, s.ID, siteURL)));
}
