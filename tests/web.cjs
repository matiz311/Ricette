const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage({viewport:{width:375,height:812}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const base = process.env.TEST_URL || 'http://127.0.0.1:8000/';
    await page.goto(base);
    await page.waitForSelector('#recipes .card');
    assert.match(await page.locator('#status').innerText(), /21 di 21 ricette/);
    assert.equal(await page.locator('#meal-seg').count(),0);
    assert.ok(await page.locator('#recipes .card').filter({hasText:'Minestrone cremoso'}).count() >= 1);
    await page.locator('#protein').check();
    await page.locator('#recipes .card').filter({hasText:'Pasta allo scoglio'}).click();
    await page.waitForSelector('#metrics .metric');
    assert.ok(await page.locator('#related .card').count() >= 1);
    assert.ok(await page.locator('#ingredients input').count() > 0);
    await page.goto(base+'#/r/pizze-e-piadine/pizza-casalinga-caputo-pizzeria?v=1-1');
    await page.waitForSelector('#top');
    assert.equal(await page.locator('#comparison tr').count(),24);
    assert.equal(await page.locator('#base option').count(),6);
    assert.match(await page.locator('#metrics .main b').innerText(),/519/);
    await page.locator('#more').click();
    assert.equal(await page.locator('#servings').inputValue(),'5');
    await page.locator('#top').selectOption('2');
    assert.equal(await page.locator('#servings').inputValue(),'4');
    await page.locator('#top').selectOption('1');
    assert.equal(await page.locator('#servings').inputValue(),'5');
    await page.reload();
    await page.waitForSelector('#top');
    assert.equal(await page.locator('#servings').inputValue(),'5');
    await page.locator('#reset').click();
    assert.equal(await page.locator('#servings').inputValue(),'4');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1), 'Overflow orizzontale mobile');
    await page.setViewportSize({width:1280,height:900});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1), 'Overflow orizzontale desktop');
    assert.deepEqual(errors,[]);
    console.log('Ricette, filtri, varianti, persistenza e viewport: OK');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
