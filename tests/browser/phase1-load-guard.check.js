// Review finding (phase 1 gate): js/catalog-logic.js is now required by js/app.js. If it
// does not arrive, the visitor must get the existing "could not load" message with the
// refresh button - not an endless opening screen.
const h = require('./_harness');

h.run(async (newPage) => {
    const state = (page) => page.evaluate(() => {
        const err = document.getElementById('loading-error');
        const splash = document.getElementById('loading');
        const btn = err ? err.querySelector('button') : null;
        return {
            errorVisible: !!err && getComputedStyle(err).display !== 'none',
            errorText: err ? err.textContent.replace(/\s+/g, ' ').trim() : '',
            button: btn ? btn.textContent.trim() : null,
            splashVisible: !!splash && getComputedStyle(splash).display !== 'none',
            cards: document.querySelectorAll('.product-card').length
        };
    });
    const expectMessage = async (page, name) => {
        await page.goto(h.SITE, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(3000);
        const s = await state(page);
        h.check(name + ': the "could not load" message is shown', s.errorVisible && s.errorText.includes('לא הצלחנו לטעון'), s);
        h.check(name + ': it has the refresh button', s.button === 'רענן דף', s);
        h.check(name + ': the opening screen is gone', !s.splashVisible, s);
    };

    // 1) the request fails (blocked / network error)
    let page = await newPage();
    await page.route('**/js/catalog-logic.js', (r) => r.abort());
    await expectMessage(page, 'file blocked');
    await page.close();

    // 2) the server answers with the home page instead of the file (what Netlify's
    //    catch-all redirect does when the file was not published)
    page = await newPage();
    await page.route('**/js/catalog-logic.js', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!DOCTYPE html><html><body>home</body></html>' }));
    await expectMessage(page, 'home page served instead of the file');
    await page.close();

    // 3) normal load is not affected
    page = await newPage();
    await h.openSite(page);
    const s = await state(page);
    h.check('normal load: products shown, no error message', s.cards > 0 && !s.errorVisible, s);
    h.check('normal load: no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
});
