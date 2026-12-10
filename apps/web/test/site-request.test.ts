import { describe, expect, it } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { siteRequest } from '../server/site-request.ts';

describe('[S8] [DR-12] every request is addressed to the configured site', () => {
  it('replaces the host and scheme a client sent, and drops forwarded ones', () => {
    const req = { headers: { host: 'evil.example', 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'http' }, protocol: 'http' } as unknown as Request;
    let called = false;
    siteRequest('https://seminars.example.org:8443')(req, {} as Response, (() => { called = true; }) as NextFunction);
    expect(called).toBe(true);
    expect(req.headers.host).toBe('seminars.example.org:8443');
    expect(req.protocol).toBe('https');
    expect(req.headers['x-forwarded-host']).toBeUndefined();
    expect(req.headers['x-forwarded-proto']).toBeUndefined();
  });
});
