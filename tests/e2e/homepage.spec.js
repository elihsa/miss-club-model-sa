// tests/e2e/homepage.spec.js
const { test, expect } = require('@playwright/test');

/**
 * Verify homepage loads and essential elements exist.
 */
test('homepage loads with hero and events preview', async ({ page }) => {
  await page.goto('/');
  // Hero section contains the brand
  const hero = page.locator('section.hero');
  await expect(hero).toBeVisible({ timeout: 10000 });
  await expect(hero.locator('img.logo')).toHaveAttribute('alt', /Miss Club Model/);

  // Events preview section: either event cards OR "no events" message
  const eventsGrid = page.locator('#eventsGrid');
  await expect(eventsGrid).toBeVisible({ timeout: 10000 });
  // Wait for async content to settle (event cards or no-events message)
  await page.waitForFunction(
    () => document.querySelectorAll('#eventsGrid .event-card, #eventsGrid > p').length > 0,
    { timeout: 15000 }
  );
  // At least one child exists in the grid
  const gridChildren = eventsGrid.locator('> *');
  await expect(gridChildren.first()).toBeVisible();

  // Footer build info present — exactly one expected
  const buildInfos = page.locator('#buildInfo');
  const buildInfoCount = await buildInfos.count();
  if (buildInfoCount !== 1) {
    test.fail(`Expected exactly 1 #buildInfo footer element; found ${buildInfoCount}. Defect: DUPLICATE_BUILDINFO_ID — index.html has two div#buildInfo elements with different content ("Build info unavailable" and "Build info pending. ← Update via CI.").`);
  } else {
    await expect(buildInfos).toBeVisible({ timeout: 10000 });
    const txt = await buildInfos.textContent();
    expect(txt).not.match(/unavailable|pending/i);
  }
});

test('homepage event cards have a working Tell Me More button and modal', async ({ page }) => {
  await page.goto('/');

  // Wait for at least one event card to render (async load from the events API)
  await page.waitForFunction(
    () => document.querySelectorAll('#eventsGrid .event-card').length > 0,
    { timeout: 15000 }
  );

  // Every event card shows a "Tell Me More" button
  const tellMeMoreButtons = page.locator('#eventsGrid .event-card button', { hasText: 'Tell Me More' });
  const cardCount = await page.locator('#eventsGrid .event-card').count();
  expect(await tellMeMoreButtons.count()).toBeGreaterThan(0);
  expect(await tellMeMoreButtons.count()).toBe(cardCount);

  // Clicking the first button opens the modal with the event name populated
  await tellMeMoreButtons.first().click();
  const modal = page.locator('#tellMeMoreModal');
  await expect(modal).toHaveClass(/show/);
  await expect(modal.locator('#modalEventName')).not.toHaveText('');
  await expect(modal.locator('#modalEventId')).not.toHaveValue('');
  await expect(modal.locator('input[name="email"]')).toBeAttached();

  // Close via the close button
  await page.locator('#tellMeMoreClose').click();
  await expect(modal).not.toHaveClass(/show/);
});