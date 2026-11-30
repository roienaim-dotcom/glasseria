// Items left open after the phase 1 review, fixed on 30.11.2026.
const { chromium } = require('playwright-core');
const h = require('./_harness');

const FX_HTML = { id: 'fx-html', name: 'בדיקה תווים', sku: 'FXHT', price: 100, sizes: ['<b>מודגש</b>', 'רגיל'], images: [] };
const FX_TAP = { id: 'fx-tap', name: 'בדיקה נגיעה כפולה', sku: 'FXTP', price: 100, sizes: ['S', 'M'], images: [] };

// A computer (not a phone) must reach the database the same reliable way phones do.
async function desktopConnection() {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'he-IL' });
    await context.route(/Firestore\/Write\//, (r) => r.abort());
    await h.useSdkVersion(context);
    const page = await context.newPage();
    await page.goto(h.SITE, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof db !== 'undefined', null, { timeout: 30000 });
    const forced = await page.evaluate(() => { const d = db._delegate || db; return d._getSettings ? d._getSettings().experimentalForceLongPolling : null; });
    await browser.close();
    return forced;
}

(async () => {
    const forced = await desktopConnection();
    await h.forEachViewport(async (newPage, label) => {
        if (label === '390x844') h.check('computer browser uses the same connection mode as phones', forced === true, forced);

        // ---------- favourites list that is open follows a background catalogue update ----------
        let page = await newPage();
        await h.openSite(page);
        await page.evaluate((fx) => { fx.forEach((f) => products.push(f)); }, [FX_HTML, FX_TAP]);
        const rows = () => page.evaluate(() => Array.from(document.querySelectorAll('#favorites-list .favorite-item')).map((r) => r.querySelector('.favorite-item-name').textContent.trim() + ' ' + r.querySelector('.favorite-item-price').textContent.replace(/\s+/g, ' ').trim()));
        await page.evaluate(() => {
            const plain = products.filter((x) => !(x.sizes || []).length && !(x.colors || []).length && !x.hidePrice && !x.outOfStock && !x.hidden);
            window.__a = plain[0].id; window.__b = plain[1].id;
            addToFavorites(window.__a, null, null, null); addToFavorites(window.__b, null, null, null);
            openFavoritesPanel();
        });
        const before = await rows();
        await page.evaluate(() => { products.find((p) => p.id === window.__a).hidden = true; products.find((p) => p.id === window.__b).price = 7777; applyProductsData('onSnapshot'); });
        let now = await rows();
        h.check('open list: a product hidden meanwhile disappears, a changed price is shown', before.length === 2 && now.length === 1 && now[0].endsWith('₪7,777'), { before, now });
        await page.evaluate(() => { products.find((p) => p.id === window.__a).hidden = false; closeFavoritesPanel(); clearFavorites(); });

        // ---------- size / colour text in the favourites list is shown as text ----------
        const htmlRow = await page.evaluate(() => {
            addToFavorites('fx-html', '<b>מודגש</b>', null, null);
            openFavoritesPanel();
            const el = document.querySelector('#favorites-list .favorite-item-selection');
            const out = { text: el.textContent.trim(), bold: !!el.querySelector('b') };
            closeFavoritesPanel(); clearFavorites();
            return out;
        });
        h.check('size text with code characters is shown as plain text', htmlRow.text === 'מידה: <b>מודגש</b>' && !htmlRow.bold, htmlRow);

        // ---------- second tap of a double tap on "confirm" must not reach the page behind ----------
        await page.evaluate(() => { openSelectionModal(products.find((x) => x.id === 'fx-tap'), null); });
        await page.waitForTimeout(450);
        const shield = await page.evaluate(() => {
            const btn = document.getElementById('btn-add-favorite');
            const r = btn.getBoundingClientRect();
            const x = r.left + r.width / 2, y = r.top + r.height / 2;
            Array.from(document.querySelectorAll('#selection-sizes .selection-option'))[0].click();
            btn.click();
            const under = document.elementFromPoint(x, y);
            return { x, y, underClass: under ? under.className : null, saved: favorites.filter((f) => f.id === 'fx-tap').length };
        });
        h.check('right after confirming, a tap in the same spot hits a shield, not the page', shield.saved === 1 && /tap-shield/.test(String(shield.underClass)), shield);
        await page.waitForTimeout(600);
        const later = await page.evaluate(([x, y]) => { const under = document.elementFromPoint(x, y); return { shieldLeft: !!document.querySelector('.tap-shield'), underClass: under ? String(under.className) : null }; }, [shield.x, shield.y]);
        h.check('the shield is gone half a second later', !later.shieldLeft, later);
        await page.evaluate(() => clearFavorites());

        // ---------- second tap of a double tap on a HEART must not land inside the window it opened ----------
        const openShield = await page.evaluate(() => {
            openSelectionModal(products.find((x) => x.id === 'fx-tap'), null);
            const under = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
            return under ? String(under.className) : null;
        });
        h.check('right after the selection window opens, a tap hits a shield, not the window', /tap-shield/.test(String(openShield)), openShield);
        await page.waitForTimeout(600);
        const openLater = await page.evaluate(() => { const left = !!document.querySelector('.tap-shield'); closeSelectionModal(); return left; });
        h.check('that shield is gone half a second later too', !openLater, openLater);
        await page.waitForTimeout(500);

        // ---------- phone typed as +9720... is accepted ----------
        const getInquiries = await h.captureInquiries(page);
        await page.evaluate(() => openLeadModal(false));
        await page.waitForTimeout(2300);
        await page.fill('#lead-name', 'בדיקה');
        await page.fill('#lead-phone', '+972 052-123-4567');
        await page.click('#lead-submit-btn');
        await page.waitForTimeout(400);
        const inq = await getInquiries();
        h.check('phone "+972 052-123-4567" is accepted and saved in local form', inq.length === 1 && inq[0].customerPhone === '0521234567', inq.map((d) => d.customerPhone));
        // ---------- a long, spaced phone number is not cut by the field ----------
        const maxLen = await page.evaluate(() => document.getElementById('lead-phone').maxLength);
        h.check('phone field is long enough for a spaced international number', maxLen >= 30, maxLen);
        await page.evaluate(() => { closeLeadModal(); openLeadModal(false); });
        await page.waitForTimeout(2300);
        await page.fill('#lead-name', 'בדיקה');
        await page.fill('#lead-phone', '');
        await page.type('#lead-phone', '00972 (0) 52-123-4567');
        await page.click('#lead-submit-btn');
        await page.waitForTimeout(400);
        const inq2 = await getInquiries();
        h.check('long spaced number is saved whole', inq2.length === 2 && inq2[1].customerPhone === '0521234567', inq2.map((d) => d.customerPhone));
        await page.evaluate(() => { closeLeadModal(); openLeadModal(false); });
        await page.waitForTimeout(2300);
        await page.fill('#lead-name', 'בדיקה');
        await page.fill('#lead-phone', '050-123456');
        await page.click('#lead-submit-btn');
        await page.waitForTimeout(400);
        const shortErr = await page.evaluate(() => document.getElementById('lead-error').textContent.trim());
        h.check('mobile number with a missing digit is refused with the usual message', (await getInquiries()).length === 2 && shortErr === 'נא למלא מספר טלפון תקין (למשל 050-1234567)', shortErr);
        h.check('no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
        await page.close();

        // ---------- a row saved by the old site (size without the only colour) joins the new one ----------
        page = await newPage();
        await h.openSite(page);
        const malibu = await page.evaluate(() => products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן').id);
        await page.close();
        page = await newPage();
        await h.openSite(page, { storage: { glasseria_favorites: JSON.stringify([{ id: malibu, selectedSize: '100', selectedColor: null, quantity: 1 }]) } });
        const merged = await page.evaluate((id) => {
            const loaded = JSON.parse(JSON.stringify(favorites));
            addToFavorites(id, '100', 'לבן', null);
            return { loaded, after: JSON.parse(JSON.stringify(favorites)), stored: JSON.parse(localStorage.getItem('glasseria_favorites')) };
        }, malibu);
        h.check('old saved row gets the only colour when the catalogue arrives', merged.loaded.length === 1 && merged.loaded[0].selectedColor === 'לבן', merged.loaded);
        h.check('adding the same size again gives one row with quantity 2', merged.after.length === 1 && merged.after[0].quantity === 2 && merged.stored.length === 1, merged);
        await page.close();

        // ---------- accessibility widget with out-of-range saved values ----------
        page = await newPage();
        await h.openSite(page, { storage: { glasseria_accessibility: JSON.stringify({ fontSize: 999, highContrast: 'false', bigCursor: 1 }) } });
        const a11y = await page.evaluate(() => ({ rootPx: parseFloat(getComputedStyle(document.documentElement).fontSize), bodyPx: parseFloat(getComputedStyle(document.body).fontSize), bodyClass: document.body.className, htmlClass: document.documentElement.className }));
        h.check('a wild saved text size is brought back into the allowed range', a11y.rootPx <= 40 && a11y.bodyPx <= 40, a11y);
        h.check('a saved switch that is not exactly "on" stays off', !/contrast/i.test(a11y.bodyClass + ' ' + a11y.htmlClass), a11y);
        h.check('no page errors with broken accessibility settings', h.pageErrors(page).length === 0, h.pageErrors(page));
        await page.close();

        // ---------- accessibility widget when the browser blocks storage ----------
        page = await newPage();
        await h.openSite(page, { blockStorage: true });
        const widget = await page.evaluate(() => !!document.querySelector('.accessibility-btn, #accessibility-btn, [class*="accessibility"]'));
        const all = h.pageErrors(page);
        h.check('storage blocked: the accessibility button is there and nothing crashes', widget && all.length === 0, { widget, all });
        await page.close();
    });
    h.finish();
})();
