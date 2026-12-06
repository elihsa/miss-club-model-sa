// tests/api/api-contract.spec.js
/**
 * API contract tests - verify endpoint structure and responses
 * Run against live site (requires BASE_URL env var)
 */
describe('API Endpoints Contract', () => {
  const BASE = process.env.BASE_URL || 'https://missclubmodel.vercel.app';

  describe('GET /api/cms', () => {
    test('returns CMS content from Google Sheets', async () => {
      const res = await fetch(`${BASE}/api/cms`);
      expect(res.ok).toBe(true);
      const json = await res.json();
      expect(json.status).toBe('success');
      expect(json.content).toBeDefined();
    });
  });

  describe('GET /api/events', () => {
    test('returns launched events', async () => {
      const res = await fetch(`${BASE}/api/events`);
      expect(res.ok).toBe(true);
      const events = await res.json();
      expect(Array.isArray(events)).toBe(true);
      events.forEach(e => {
        expect(e.name).toBeDefined();
        expect(e.event_date).toBeDefined();
        // Status column may not exist in DB yet - check if present
        if (e.status !== undefined) {
          expect(e.status).toBe('launched');
        }
      });
    });
  });

  describe('GET /api/settings', () => {
    test('returns site settings', async () => {
      const res = await fetch(`${BASE}/api/settings`);
      expect(res.ok).toBe(true);
      const json = await res.json();
      expect(json.status).toBe('success');
      expect(json.data).toBeDefined();
    });
  });

  describe('GET /api/candidates', () => {
    test('returns candidate display fields only, no applicant PII', async () => {
      const res = await fetch(`${BASE}/api/candidates`);
      expect(res.ok).toBe(true);
      const json = await res.json();
      expect(Array.isArray(json)).toBe(true);
      // Applicant PII stays server-side. The pageant-profile fields the public
      // profile page renders (height, occupation, education, talent, instagram,
      // fullbody_url) are deliberately public - see SPEC 2026-12-06 entry.
      const PRIVATE_FIELDS = ['email', 'phone', 'dob', 'address', 'video_url', 'emergency_name', 'emergency_phone', 'terms', 'media_release', 'headshot_name', 'headshot_type', 'headshot_size', 'fullbody_name', 'fullbody_type', 'fullbody_size', 'video_name', 'video_type', 'video_size'];
      for (const row of json) {
        for (const field of PRIVATE_FIELDS) {
          expect(row).not.toHaveProperty(field);
        }
      }
    });
  });

  describe('POST /api/settings - without auth', () => {
    test('rejects unauthorized requests', async () => {
      const res = await fetch(`${BASE}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ site_name: 'unauth-test' })
      });
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/events - without auth', () => {
    test('rejects unauthorized requests', async () => {
      const res = await fetch(`${BASE}/api/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'unauth test' })
      });
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/admin - without auth', () => {
    test('rejects unauthorized requests', async () => {
      const res = await fetch(`${BASE}/api/admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'updateStatus' })
      });
      expect(res.status).toBe(401);
    });
  });

  describe('OPTIONS preflight', () => {
    const endpoints = ['/api/submit', '/api/admin', '/api/events', '/api/organizers'];

    test.each(endpoints)('OPTIONS %s returns 200 with CORS headers', async (path) => {
      const res = await fetch(`${BASE}${path}`, { method: 'OPTIONS' });
      expect(res.status).toBe(200);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBeDefined();
    });
  });
});
