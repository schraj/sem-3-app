import { describe, expect, it } from 'vitest';
import { returnPath } from '../../src/rules/return-path.ts';

const SITE = 'https://seminars.example.org';
const ON_A_PATH = 'https://example.org/seminars';

describe('[S9] [QR-22] where sign-in returns', () => {
  it('keeps a path of this site, with its query', () => {
    expect(returnPath('/seminars/12', SITE)).toBe('/seminars/12');
    expect(returnPath('/seminars/12?x=1&y=%2F', SITE)).toBe('/seminars/12?x=1&y=%2F');
    expect(returnPath('/a/../seminars/3', SITE)).toBe('/seminars/3');
  });

  it('drops a fragment', () => {
    expect(returnPath('/seminars/12#top', SITE)).toBe('/seminars/12');
  });

  it.each([
    ['nothing', undefined], ['empty', ''], ['null', null],
    ['another host', 'https://evil.example/'], ['this host, absolute', 'https://seminars.example.org/seminars/1'],
    ['scheme-relative', '//evil.example/x'], ['a scheme', 'javascript:alert(1)'], ['a data address', 'data:text/html,x'],
    ['back slashes', '/\\evil.example'], ['back slash first', '\\\\evil.example'], ['back slash later', '/x\\y'],
    ['a tab inside', '/\t/evil.example'], ['a line feed inside', '/\n/evil.example'], ['a carriage return inside', '/\r/evil.example'],
    ['a leading space', ' /seminars/1'], ['a leading tab', '\t//evil.example'], ['relative', 'seminars/1'],
    ['an encoded scheme', 'https%3A%2F%2Fevil.example'], ['a user part', '//user@evil.example'],
    ['dots that leave two slashes', '/..//evil.example'], ['a dot that leaves two slashes', '/.//evil.example'],
    ['encoded dots that leave two slashes', '/%2e%2e//evil.example'],
  ])('%s goes to the list', (_why, asked) => {
    expect(returnPath(asked, SITE)).toBe('/');
  });

  it('an encoded pair of slashes stays a path of this site, never another host', () => {
    expect(returnPath('/%2F%2Fevil.example', SITE)).toBe('/%2F%2Fevil.example');
  });

  it('a site address with a path: the origin decides, and the path is kept as asked', () => {
    expect(returnPath('/seminars/x', ON_A_PATH)).toBe('/seminars/x');
    expect(returnPath('//evil.example', ON_A_PATH)).toBe('/');
  });
});
