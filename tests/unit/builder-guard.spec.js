process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_KEY = 'unit-test-secret';
const { signBuilderToken, verifyBuilderToken } = require('../../lib/builderGuard');

describe('Site Builder token', () => {
  test('valid for the same user inside the hour', () => {
    const t = signBuilderToken('user-1', 1000);
    expect(verifyBuilderToken(t, 'user-1', 2000)).toBe(true);
  });
  test('rejected for another user', () => {
    expect(verifyBuilderToken(signBuilderToken('user-1', 1000), 'user-2', 2000)).toBe(false);
  });
  test('rejected after 60 minutes', () => {
    expect(verifyBuilderToken(signBuilderToken('user-1', 1000), 'user-1', 1000 + 61 * 60 * 1000)).toBe(false);
  });
  test('rejected when tampered with or empty', () => {
    const t = signBuilderToken('user-1', 1000);
    expect(verifyBuilderToken(t.slice(0, -2) + 'xx', 'user-1', 2000)).toBe(false);
    expect(verifyBuilderToken('', 'user-1', 2000)).toBe(false);
    expect(verifyBuilderToken(undefined, 'user-1', 2000)).toBe(false);
  });
});
