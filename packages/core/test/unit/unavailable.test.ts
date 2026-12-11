import { describe, expect, it } from 'vitest';
import { errorSummary, isNotAvailable, NotAvailableError } from '../../src/errors.ts';

const coded = (code: string, message = 'x') => Object.assign(new Error(message), { code });

describe('[S17] which errors mean "not available"', () => {
  it('the core\'s own "not available", also when wrapped', () => {
    expect(isNotAvailable(new NotAvailableError('the settings row is missing'))).toBe(true);
    expect(isNotAvailable(new Error('outer', { cause: new NotAvailableError('inner') }))).toBe(true);
  });

  it('a database that cannot be reached, is shutting down, is starting, or is full', () => {
    for (const code of ['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', '57P01', '57P03', '53300', '08006', '08001']) {
      expect(isNotAvailable(coded(code)), code).toBe(true);
    }
    expect(isNotAvailable(new Error('timeout exceeded when trying to connect'))).toBe(true);
    expect(isNotAvailable(new Error('Connection terminated unexpectedly'))).toBe(true);
    expect(isNotAvailable(new AggregateError([coded('ECONNREFUSED'), coded('ECONNREFUSED')]))).toBe(true);
  });

  it('a fault is not: a failed constraint, a syntax error, a plain error', () => {
    for (const e of [coded('23505'), coded('42601'), coded('22P02'), new TypeError('x is undefined'), 'a string', null]) {
      expect(isNotAvailable(e)).toBe(false);
    }
  });
});

describe('[S18] what is logged of an error', () => {
  it('is its name and code along the cause chain, never its message', () => {
    const e = new NotAvailableError('the database could not be read', { cause: coded('ECONNREFUSED', 'connect ECONNREFUSED 10.0.0.1:5432 password=secret') });
    const s = errorSummary(e);
    expect(s).toBe('NotAvailableError <- Error ECONNREFUSED');
    expect(s).not.toMatch(/secret|10\.0\.0\.1|database/);
  });
});

describe('[S17] a "not available" from another copy of the core is still recognised', () => {
  it('an error carrying the registered mark, of a class this copy never made', () => {
    const mark = Symbol.for('sem3.error.notAvailable');
    class Elsewhere extends Error { readonly [mark] = true; }
    expect(isNotAvailable(new Elsewhere('not available: elsewhere'))).toBe(true);
    expect(isNotAvailable(new Error('not available: elsewhere'))).toBe(false);
  });
});
