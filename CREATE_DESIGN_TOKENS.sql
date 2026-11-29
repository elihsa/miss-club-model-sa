-- DESIGN TOKENS — editable site theming
-- The Site Builder (/design-system) saves visual design tokens here. The
-- frontend loader (assets/design-tokens.js) reads them on every page and
-- applies them to :root so the live site matches the published design.
--
-- Run this once in the Supabase SQL Editor. It's idempotent (safe to re-run).

-- Seed a default design_tokens row (values mirror each page's hardcoded defaults).
INSERT INTO site_settings (key, value, description) VALUES
('design_tokens', '{
  "colorGold": "#c9a84c",
  "colorGoldLight": "#f0d878",
  "colorGoldDark": "#8b6914",
  "colorBlack": "#0a0a0a",
  "colorDark": "#1a1a1a",
  "colorDarker": "#121212",
  "colorCream": "#f5f0e8",
  "colorTextMuted": "#999999",
  "colorCardBg": "#1a1a1a",
  "colorBorder": "#2a2a2a",
  "fontHeading": "\u0027Playfair Display\u0027, serif",
  "fontBody": "\u0027Inter\u0027, sans-serif",
  "fontButton": "\u0027Playfair Display\u0027, serif",
  "containerMax": "1400px",
  "sectionPy": "100px",
  "sectionPx": "40px",
  "radiusBtn": "8px",
  "radiusCard": "16px",
  "transitionNormal": "300ms ease",
  "shadowMd": "0 8px 24px rgba(0,0,0,0.3)",
  "shadowGold": "0 8px 30px rgba(201,168,76,0.3)",
  "animFadeIn": "300ms",
  "animSlideUp": "400ms"
}', 'Visual design tokens edited via the Site Builder')
ON CONFLICT (key) DO NOTHING;