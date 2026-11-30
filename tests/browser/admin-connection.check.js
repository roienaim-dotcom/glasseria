// The admin panel must reach the database the same reliable way the public site does
// (see glasseria/js/firebase-config.js). Checked up to the login screen only: nothing is
// typed, no login is attempted, writes are blocked.
const { chromium } = require('playwright-core');
const h = require('./_harness');

(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'he-IL' });
    await context.route(/Firestore\/Write\//, (r) => r.abort());
    await h.useSdkVersion(context);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(h.SITE + 'admin/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof db !== 'undefined' && typeof auth !== 'undefined', null, { timeout: 30000 });
    await page.waitForTimeout(2500);
    const state = await page.evaluate(() => {
        const d = db._delegate || db;
        const settings = d._getSettings ? d._getSettings() : {};
        const visible = (el) => !!el && getComputedStyle(el).display !== 'none';
        return {
            forced: settings.experimentalForceLongPolling === true,
            loginShown: Array.from(document.querySelectorAll('input[type="password"]')).some((el) => visible(el) && el.offsetParent !== null),
            collectionsReady: typeof productsCollection !== 'undefined' && typeof categoriesCollection !== 'undefined'
        };
    });
    h.check('admin panel uses the same connection mode as the site', state.forced, state);
    h.check('admin panel still reaches its login screen', state.loginShown && state.collectionsReady, state);
    h.check('admin panel: no page errors', errors.length === 0, errors);
    await browser.close();
    h.finish();
})();
