// Na raiz, sirva a home com python3 -m http.server 8765 --bind 127.0.0.1
// Em outro terminal, execute node scripts/tests/verify-mastercore-scroll.cjs
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { chromium } = require('playwright');

let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(() => browser?.close());

for (const mobile of [false, true]) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  for (const reducedMotion of ['no-preference', 'reduce']) {
    test(`${viewport.width}x${viewport.height} · ${reducedMotion}`, async t => {
      const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile, reducedMotion });
      t.after(() => page.close());
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('console', msg => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      page.on('pageerror', err => errors.push(err.message));
      // Isole a telemetria externa sem filtrar erros de console da home.
      await page.route('https://www.googletagmanager.com/gtag/js**', route =>
        route.fulfill({ contentType: 'application/javascript', body: '' }));
      await page.goto('http://127.0.0.1:8765/');
      await page.waitForFunction(() => window.mcJourney?.active === true && window.core3d.ready);
      await page.locator('#journey.travelling').waitFor();
      assert.equal(await page.locator('.viewfinder').evaluate(el => getComputedStyle(el).position), 'sticky');

      const frames = new Set();
      const fractions = [];
      for (const ratio of [0, .25, .5, .75]) {
        await page.evaluate(ratio => {
          const track = document.querySelector('#journey');
          const top = scrollY + track.getBoundingClientRect().top;
          scrollTo({ top: top + ratio * (track.offsetHeight - innerHeight), behavior: 'instant' });
        }, ratio);
        await page.waitForFunction(ratio => {
          const track = document.querySelector('#journey');
          const value = parseFloat(track.style.getPropertyValue('--fraction'));
          return ratio === 0 ? value === 0 : track.classList.contains('playing') && value >= ratio - .01;
        }, ratio);
        const fraction = await page.locator('#journey').evaluate(el => Number(el.style.getPropertyValue('--fraction')));
        if (ratio) assert.ok(fraction > fractions.at(-1));
        fractions.push(fraction);
        const selected = await page.locator('.companies [role=tab]').evaluateAll(tabs =>
          tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true'));
        assert.equal(selected, Math.max(0, ratio * 4 - 1));
        if (!ratio) continue;

        const frame = await page.locator('canvas.sequence').evaluate(canvas => {
          if (canvas.width <= 300) return null;
          const sample = document.createElement('canvas');
          sample.width = sample.height = 64;
          const ctx = sample.getContext('2d');
          ctx.drawImage(canvas, 0, 0, 64, 64);
          return ctx.getImageData(0, 0, 64, 64).data.some(Boolean) ? sample.toDataURL() : null;
        });
        assert.ok(frame, 'Canvas pequeno ou vazio');
        frames.add(frame);
      }
      assert.equal(frames.size, 3);
      assert.ok(fractions.at(-1) > .5);
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.locator('#inicio .mc-motion').click();
      await page.waitForFunction(() => document.querySelector('#inicio').classList.contains('mc-paused')
        && window.mcJourney?.active === false);
      assert.deepEqual(errors, []);
      t.diagnostic('Frações ' + fractions.join(', '));
    });
  }
}
