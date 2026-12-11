// Where sign-in returns (statement S9): only to an address on this site. The address asked for is resolved as a
// browser resolves it against the site's address; the answer is that address's path and query, and only if the
// answer itself, resolved again as a browser would resolve a redirect to it, stays on the site's origin. Anything
// else, and anything a browser would read differently from how it is written, gives the list.

/** The path and query to go to after sign-in, or '/' (the list). */
export function returnPath(asked: string | null | undefined, siteUrl: string): string {
  if (!asked) return '/';
  // A browser drops tab, line feed and carriage return anywhere and reads a back slash as a slash; such a value is
  // refused rather than guessed at, as is anything that does not start as a path of this site.
  if (/[\t\n\r\\]/.test(asked) || !asked.startsWith('/') || asked.startsWith('//')) return '/';
  const origin = new URL(siteUrl).origin;
  let path: string;
  try {
    const resolved = new URL(asked, siteUrl);
    if (resolved.origin !== origin) return '/';
    path = `${resolved.pathname}${resolved.search}`;
  } catch {
    return '/';
  }
  // Dot segments can leave a path that starts with two slashes, which a browser reads as another host.
  if (path.startsWith('//') || new URL(path, siteUrl).origin !== origin) return '/';
  return path;
}
