import { UsageError } from './run.ts';

// Reading a password for a command: from standard input (everything up to the end, less one final line ending), or
// at a prompt on the terminal that shows nothing of what is typed, asked twice. Standard input is read only from a pipe
// or a file: with a terminal there, what is typed would show on the screen, so the command refuses (DR-11).

async function readAll(stream: NodeJS.ReadStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

/** One line typed at the terminal without echo; Ctrl-C ends the command. */
function hiddenLine(prompt: string): Promise<string> {
  const input = process.stdin;
  process.stderr.write(prompt);
  input.setRawMode(true);
  input.resume();
  input.setEncoding('utf8');
  let typed = '';
  return new Promise((resolve, reject) => {
    const done = (fn: () => void) => { input.setRawMode(false); input.pause(); input.off('data', onData); process.stderr.write('\n'); fn(); };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done(() => resolve(typed));
        if (ch === '\u0003') return done(() => reject(new UsageError('cancelled')));
        if (ch === '\u007f' || ch === '\b') typed = [...typed].slice(0, -1).join('');
        else typed += ch;
      }
    };
    input.on('data', onData);
  });
}

export async function readPassword({ fromStdin }: { fromStdin: boolean }): Promise<string> {
  if (fromStdin) {
    if (process.stdin.isTTY) throw new UsageError('--password-stdin reads a pipe or a file, not the terminal: leave it out to be asked at a hidden prompt');
    const p = await readAll(process.stdin);
    if (!p) throw new UsageError('no password on standard input');
    return p;
  }
  if (!process.stdin.isTTY) throw new UsageError('no terminal to ask for the password: use --password-stdin');
  const first = await hiddenLine('Password: ');
  const second = await hiddenLine('Password again: ');
  if (first !== second) throw new UsageError('the two passwords differ');
  if (!first) throw new UsageError('a password is needed');
  return first;
}
