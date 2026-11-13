/* Serve the repository on :4173, then run with an existing Playwright install:
   PLAYWRIGHT_MODULE=/path/to/playwright node tests/motion-check.cjs */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const output = process.env.PORTFOLIO_ARTIFACTS || '/tmp/jcasol-motion';
const base = process.env.PORTFOLIO_URL || 'http://127.0.0.1:4173';
const results = [];
fs.mkdirSync(output, { recursive: true });

async function position(page, selector, fraction) {
  await page.locator(selector).evaluate((element, fraction) => {
    let top = 0;
    for (let node = element; node; node = node.offsetParent) top += node.offsetTop;
    scrollTo({ top: top - innerHeight + Math.min(element.offsetHeight, innerHeight) * fraction, behavior: 'instant' });
  }, fraction);
  await page.waitForTimeout(120);
}
async function check(name, fn) {
  try { results.push({ name, passed: true, evidence: await fn() }); }
  catch (error) { results.push({ name, passed: false, error: error.message }); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const errors = [];
  for (const fallback of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    if (fallback) await context.addInitScript(() => { window.ViewTimeline = undefined; });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2400);
    const engine = fallback ? 'fallback' : 'native';
    await check(`${engine}: scroll depth progresses and reverses`, async () => {
      const angle = () => page.locator('.rbx-card').evaluate(element => parseFloat(getComputedStyle(element).rotate.replace('x ', '')));
      await position(page, '.rbx-card', .2); const early = await angle();
      await page.screenshot({ path: `${output}/${engine}-window-entry.png` });
      await position(page, '.rbx-card', .85); const late = await angle();
      await position(page, '.rbx-card', .2); const reversed = await angle();
      assert.ok(early > late + 2, JSON.stringify({early, late}));
      assert.ok(Math.abs(early - reversed) < .3, JSON.stringify({early, reversed}));
      return { early, late, reversed };
    });
    await check(`${engine}: portrait depth preserves its size and resets at top`, async () => {
      await page.evaluate(() => scrollTo({top:0,behavior:'instant'})); await page.waitForTimeout(120);
      const before = await page.locator('.developer-profile').boundingBox();
      await page.evaluate(() => scrollTo({top:350,behavior:'instant'})); await page.waitForTimeout(120);
      const shifted = await page.locator('.portrait-viewport').evaluate(e => getComputedStyle(e).translate);
      await page.evaluate(() => scrollTo({top:0,behavior:'instant'})); await page.waitForTimeout(120);
      const reset = await page.locator('.portrait-viewport').evaluate(e => getComputedStyle(e).translate);
      const after = await page.locator('.developer-profile').boundingBox();
      assert.notEqual(shifted, reset); assert.equal(before.width, after.width); assert.equal(before.height, after.height);
      return { shifted, reset, portraitWidth: after.width };
    });
    await check(`${engine}: architecture and experience trace the scroll`, async () => {
      await position(page, '.stack-blueprint', .1);
      const start = await page.locator('.motion-circuit-trace').first().evaluate(e => parseFloat(getComputedStyle(e).strokeDashoffset));
      await position(page, '.stack-blueprint', .95);
      const end = await page.locator('.motion-circuit-trace').first().evaluate(e => parseFloat(getComputedStyle(e).strokeDashoffset));
      assert.ok(start > end + .3, JSON.stringify({start, end}));
      await position(page, '.gitlog', .3);
      const first = await page.locator('.motion-git-trace').evaluate(e => new DOMMatrix(getComputedStyle(e).transform).m22);
      await page.evaluate(() => scrollBy({top:900,behavior:'instant'})); await page.waitForTimeout(120);
      const next = await page.locator('.motion-git-trace').evaluate(e => new DOMMatrix(getComputedStyle(e).transform).m22);
      assert.ok(next > first, JSON.stringify({first, next}));
      return { circuit: [start, end], git: [first, next] };
    });
    await check(`${engine}: filtering and content expansion keep motion aligned`, async () => {
      await page.locator('[data-filter="client"]').click();
      await page.locator('[data-filter="all"]').click();
      await page.locator('#about-note-build').evaluate(e => { e.open = true; });
      await page.waitForTimeout(350);
      await position(page, '.rbx-card', .8);
      const angle = await page.locator('.rbx-card').evaluate(e => parseFloat(getComputedStyle(e).rotate.replace('x ', '')));
      assert.ok(angle >= 0 && angle < 3, String(angle));
      assert.equal(await page.locator('#projects h3').count(), 11);
      return { angle, projects: 11 };
    });
    await check(`${engine}: live reduced motion cancels every added effect`, async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' }); await page.waitForTimeout(150);
      assert.equal(await page.locator('html').evaluate(e => e.classList.contains('scroll-motion')), false);
      assert.equal(await page.locator('.rbx-card').evaluate(e => getComputedStyle(e).rotate), 'none');
      assert.equal(await page.locator('.motion-git-trace').isVisible(), false);
      assert.equal(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), 0);
      await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.waitForTimeout(150);
      assert.equal(await page.locator('html').evaluate(e => e.classList.contains('scroll-motion')), true);
      assert.equal(await page.locator('.motion-git-trace').count(), 1);
      assert.equal(await page.locator('.motion-circuit-trace').count(), 2);
      return 'Spatial motion cancels immediately and rebuilds without duplicate decorations';
    });
    await check(`${engine}: responsive scroll has no horizontal overflow`, async () => {
      const widths = [];
      for (const width of [320, 390, 560, 700, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForTimeout(150);
        await position(page, '.rbx-card', .5);
        const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        widths.push({width, documentWidth});
        assert.ok(documentWidth <= width, JSON.stringify(widths));
      }
      await page.setViewportSize({width:390,height:844});
      await position(page, '.rbx-card', .6);
      await page.screenshot({path:`${output}/${engine}-mobile.png`});
      return widths;
    });
    await context.close();
  }
  await check('No JavaScript errors in either animation engine', async () => { assert.deepEqual(errors, []); return errors; });
  fs.writeFileSync(`${output}/motion-results.json`, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  await browser.close();
  if (results.some(result => !result.passed)) process.exitCode = 1;
})().catch(error => { console.error(error); process.exit(1); });
