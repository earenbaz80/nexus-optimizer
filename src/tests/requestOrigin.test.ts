import { describe, it, expect } from 'vitest';
import {
  isSameRequestOrigin,
  isMutationAllowed,
  shouldIssueSessionCookie
} from '../shared/requestOrigin.js';

const HOST = '127.0.0.1:3000';

describe('isSameRequestOrigin', () => {
  it('accepts the exact host and port', () => {
    expect(isSameRequestOrigin('http://127.0.0.1:3000', HOST)).toBe(true);
    expect(isSameRequestOrigin('http://localhost:3000', 'localhost:3000')).toBe(true);
    expect(isSameRequestOrigin('http://[::1]:3000', '[::1]:3000')).toBe(true);
  });

  it('rejects another loopback port', () => {
    expect(isSameRequestOrigin('http://127.0.0.1:8080', HOST)).toBe(false);
    expect(isSameRequestOrigin('http://localhost:5173', HOST)).toBe(false);
  });

  it('rejects a different loopback hostname', () => {
    expect(isSameRequestOrigin('http://localhost:3000', HOST)).toBe(false);
  });

  it('rejects non-loopback, malformed and opaque origins', () => {
    expect(isSameRequestOrigin('http://evil.com', HOST)).toBe(false);
    expect(isSameRequestOrigin('null', HOST)).toBe(false);
    expect(isSameRequestOrigin('not a url', HOST)).toBe(false);
    expect(isSameRequestOrigin('', HOST)).toBe(false);
    expect(isSameRequestOrigin('file://127.0.0.1:3000', HOST)).toBe(false);
  });
});

describe('isMutationAllowed', () => {
  it('accepts a POST from the app itself', () => {
    expect(isMutationAllowed({ origin: 'http://127.0.0.1:3000', host: HOST })).toBe(true);
    expect(
      isMutationAllowed({ origin: 'http://127.0.0.1:3000', host: HOST, secFetchSite: 'same-origin' })
    ).toBe(true);
  });

  it('rejects a POST from another page on 127.0.0.1 (same-site, different port)', () => {
    expect(isMutationAllowed({ origin: 'http://127.0.0.1:8080', host: HOST })).toBe(false);
    expect(
      isMutationAllowed({ origin: 'http://127.0.0.1:8080', host: HOST, secFetchSite: 'same-site' })
    ).toBe(false);
    // Even without an Origin header, the fetch metadata alone is disqualifying.
    expect(isMutationAllowed({ origin: undefined, host: HOST, secFetchSite: 'same-site' })).toBe(false);
  });

  it('rejects cross-site requests', () => {
    expect(
      isMutationAllowed({ origin: 'https://evil.com', host: HOST, secFetchSite: 'cross-site' })
    ).toBe(false);
    expect(isMutationAllowed({ origin: 'https://evil.com', host: HOST })).toBe(false);
  });

  it('rejects an opaque origin', () => {
    expect(isMutationAllowed({ origin: 'null', host: HOST })).toBe(false);
  });

  it('accepts non-browser clients (no Origin, no Sec-Fetch-Site)', () => {
    expect(isMutationAllowed({ origin: undefined, host: HOST })).toBe(true);
  });
});

describe('shouldIssueSessionCookie', () => {
  const nav = {
    method: 'GET',
    accept: 'text/html,application/xhtml+xml',
    host: HOST
  };

  it('issues the cookie on a top-level same-origin navigation', () => {
    expect(shouldIssueSessionCookie({ ...nav, secFetchMode: 'navigate', secFetchSite: 'none' })).toBe(true);
    expect(
      shouldIssueSessionCookie({
        ...nav,
        secFetchMode: 'navigate',
        secFetchSite: 'same-origin',
        origin: 'http://127.0.0.1:3000'
      })
    ).toBe(true);
  });

  it('refuses a request that does not prove it is a top-level navigation', () => {
    expect(shouldIssueSessionCookie(nav)).toBe(false);
    expect(shouldIssueSessionCookie({ ...nav, secFetchMode: 'navigate' })).toBe(false);
    expect(shouldIssueSessionCookie({ ...nav, secFetchSite: 'none' })).toBe(false);
  });

  it('refuses to issue it to another app running on 127.0.0.1', () => {
    expect(
      shouldIssueSessionCookie({
        ...nav,
        secFetchMode: 'navigate',
        secFetchSite: 'same-site',
        origin: 'http://127.0.0.1:8080'
      })
    ).toBe(false);
  });

  it('refuses cross-site navigations and subresource/fetch requests', () => {
    expect(shouldIssueSessionCookie({ ...nav, secFetchSite: 'cross-site' })).toBe(false);
    expect(shouldIssueSessionCookie({ ...nav, secFetchMode: 'cors' })).toBe(false);
    expect(shouldIssueSessionCookie({ ...nav, secFetchMode: 'no-cors' })).toBe(false);
    expect(shouldIssueSessionCookie({ ...nav, accept: 'application/json' })).toBe(false);
    expect(shouldIssueSessionCookie({ ...nav, method: 'POST' })).toBe(false);
  });

  it('refuses a loopback origin that does not match the Host header', () => {
    expect(
      shouldIssueSessionCookie({ ...nav, origin: 'http://127.0.0.1:8080' })
    ).toBe(false);
  });
});
