// fl-tenant.ts is a copy of core's rule (src/middleware/tenant.ts); these pin the parts a request can vary.
import { describe, expect, test } from 'bun:test';
import { parseMap, tenantOf } from '../fl-tenant.ts';

const req = (headers: Record<string, string> = {}) => new Request('http://local/', { headers });
const env = (e: Record<string, string> = {}) => e;

describe('tenantOf', () => {
  test('no header is the default tenant; any of the three id headers names one', () => {
    expect(tenantOf(req(), env())).toBe('default');
    expect(tenantOf(undefined, env())).toBe('default');
    for (const h of ['x-oracle-tenant', 'x-tenant-id', 'x-org-id']) expect(tenantOf(req({ [h]: 'acme' }), env())).toBe('acme');
  });
  test('the headers must agree; an invalid or reserved id is refused', () => {
    expect(tenantOf(req({ 'x-oracle-tenant': 'acme', 'x-org-id': 'acme' }), env())).toBe('acme');
    expect(() => tenantOf(req({ 'x-oracle-tenant': 'acme', 'x-org-id': 'beta' }), env())).toThrow('conflicting tenant headers');
    expect(() => tenantOf(req({ 'x-oracle-tenant': '-bad' }), env())).toThrow('invalid tenant id');
    expect(() => tenantOf(req({ 'x-oracle-tenant': 'constructor' }), env())).toThrow('invalid tenant id');
  });
  test('an API key or Bearer token names its tenant (ORACLE_TENANT_API_KEYS), and cannot disagree with a header', () => {
    const e = env({ ORACLE_TENANT_API_KEYS: 'acme=key-a,beta=key-b' });
    expect(tenantOf(req({ 'x-api-key': 'key-b' }), e)).toBe('beta');
    expect(tenantOf(req({ authorization: 'Bearer key-a' }), e)).toBe('acme');
    expect(tenantOf(req({ 'x-api-key': 'unknown' }), e)).toBe('default');
    expect(tenantOf(req({ 'x-api-key': 'key-a', 'x-oracle-tenant': 'acme' }), e)).toBe('acme');
    expect(() => tenantOf(req({ 'x-api-key': 'key-a', 'x-oracle-tenant': 'beta' }), e)).toThrow('conflicting tenant credentials');
  });
  test('ORACLE_TENANT_TOKENS: a tenant with a token needs it', () => {
    const e = env({ ORACLE_TENANT_TOKENS: '{"acme":"s3"}' });
    expect(() => tenantOf(req({ 'x-oracle-tenant': 'acme' }), e)).toThrow('tenant token required');
    expect(() => tenantOf(req({ 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'no' }), e)).toThrow('invalid tenant token');
    expect(tenantOf(req({ 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 's3' }), e)).toBe('acme');
    expect(tenantOf(req({ 'x-oracle-tenant': 'beta' }), e)).toBe('beta');
  });
});

describe('parseMap', () => {
  test('JSON and comma forms; a broken one is refused, not ignored', () => {
    expect(parseMap('{"a":"1"}')).toEqual({ a: '1' });
    expect(parseMap('a=1, b=x=y')).toEqual({ a: '1', b: 'x=y' });
    expect(parseMap(undefined)).toEqual({});
    expect(() => parseMap('{oops')).toThrow('invalid tenant token config');
    expect(() => parseMap('a=')).toThrow('invalid tenant token config');
  });
});
