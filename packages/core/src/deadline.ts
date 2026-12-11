/**
 * The outcome of `work`, or `late` when it has not settled within `ms` (DR-07's overall deadlines). The work is not
 * stopped; a caller that must know of a late outcome keeps its own hold on the promise. A rejection of `work` within
 * the deadline is passed on.
 */
export async function withinDeadline<T, L>(work: Promise<T>, ms: number, late: L): Promise<T | L> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<L>((resolve) => { timer = setTimeout(() => resolve(late), ms); });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
