// Test del ricettario nel browser (telefono e desktop).
// Uso: avviare `python -m http.server 8000`, poi `node tests/web.cjs`.
// Variabili facoltative: TEST_URL (indirizzo), CHROME_PATH (browser già installato).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  try {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/api\.github\.com/.test(m.text())) errors.push(m.text()); });
    const base = process.env.TEST_URL || 'http://127.0.0.1:8000/';

    // Catalogo
    await page.goto(base);
    await page.waitForSelector('#recipes .card');
    assert.match(await page.locator('#status').innerText(), /^13 ricette/);
    await page.locator('#filter-chips .chip', { hasText: 'proteine' }).click();
    assert.match(await page.locator('#status').innerText(), /di 13 ricette/);
    await page.locator('#recipes .card', { hasText: 'Pasta allo scoglio' }).locator('.card-link').click();
    await page.waitForSelector('#view-recipe:not([hidden])');
    assert.ok(await page.locator('#related .card').count() >= 1);
    assert.ok(await page.locator('#ingredients .ing').count() > 0);

    // Pizza componibile: abbinamento consigliato, porzioni, persistenza
    await page.goto(base + '#/r/pizze-e-piadine/pizza-casalinga-caputo-pizzeria?v=1-1');
    await page.waitForSelector('#chooser .chip');
    assert.match(await page.locator('#price').innerText(), /519/);
    await page.locator('#more').click();
    assert.equal(await page.locator('#servings').inputValue(), '5');
    await page.locator('#chooser .chip', { hasText: 'dose pranzo' }).click();
    assert.match(await page.locator('#price').innerText(), /559/);
    assert.equal(await page.locator('#servings').inputValue(), '4');
    await page.locator('#chooser .chip', { hasText: 'dose cena' }).click();
    assert.equal(await page.locator('#servings').inputValue(), '5');
    await page.reload();
    await page.waitForSelector('#chooser .chip');
    assert.equal(await page.locator('#servings').inputValue(), '5');
    await page.locator('#edit-toggle').click();
    await page.locator('#reset').click();
    assert.equal(await page.locator('#servings').inputValue(), '4');

    // Valori per l'app conta calorie
    await page.locator('#tabs [data-tab=app]').click();
    const exported = await page.locator('#export').innerText();
    for (const v of ['519', '76,3', '35,8', '6,9']) assert.ok(exported.includes(v), 'Valore esportato mancante: ' + v);

    // Menu del giorno e lista della spesa
    await page.locator('#cta-add').click();
    await page.locator('#sheet-content .primary').click();
    assert.equal(await page.locator('#menu-badge').innerText(), '1');
    await page.goto(base + '#/menu');
    await page.waitForSelector('#menu-summary .ring');
    assert.match(await page.locator('#menu-summary').innerText(), /519/);
    await page.goto(base + '#/spesa');
    assert.match(await page.locator('#spesa-list').innerText(), /Skyr/);

    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Overflow orizzontale mobile');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(base);
    await page.waitForSelector('#recipes .card');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Overflow orizzontale desktop');
    assert.deepEqual(errors, []);
    console.log('Catalogo, varianti, persistenza, esportazione, menu e spesa: OK');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
