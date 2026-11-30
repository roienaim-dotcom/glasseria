// The redesigned shell on a computer screen (1280x800, mouse): the top bar stays, the phone
// tab bar is gone but "my list" is still one click away, the product window shows the
// picture and the details side by side with the add button on screen.
const { chromium } = require('playwright-core');
const h = require('./_harness');

(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const check = (name, ok, detail) => h.check('desktop: ' + name, ok, detail);
    try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'he-IL' });
        await context.route(/Firestore\/Write\//, (r) => r.abort());
        await h.useSdkVersion(context);
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        await h.openSite(page);
        const vp = { w: 1280, h: 800 };
        const box = (sel) => page.evaluate((s) => {
            const el = document.querySelector(s);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height), display: cs.display, visibility: cs.visibility, position: cs.position };
        }, sel);
        const onScreen = (b) => !!b && b.display !== 'none' && b.visibility !== 'hidden' && b.width > 0 && b.height > 0 && b.top >= 0 && b.bottom <= vp.h && b.left >= 0 && b.right <= vp.w;
        // html and body hide sideways overflow, so every visible element is measured against the window
        const pageWider = () => page.evaluate(() => {
            const vw = document.documentElement.clientWidth;
            const allowed = '.product-image-carousel, .modal-image-carousel, .chips, .favorites-panel:not(.active), .accessibility-panel:not(.active), .skip-link, .lead-hp, .sr-only, .loading, .tap-shield';
            const out = [];
            document.querySelectorAll('body *').forEach((el) => {
                if (el.closest(allowed)) return;
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden') return;
                const r = el.getBoundingClientRect();
                if (r.width === 0 || r.height === 0) return;
                if (r.right > vw + 1 || r.left < -1) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).split(' ')[0]) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
            });
            return out.length ? out.slice(0, 5) : false;
        });
        const tappable = (sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) return false; const r = el.getBoundingClientRect(); const under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!under && (under === el || el.contains(under)); }, sel);

        await page.evaluate(() => window.scrollTo(0, 1500));
        await page.waitForTimeout(250);
        const header = await box('.header');
        check('top bar is fixed and on screen after scrolling', onScreen(header) && header.position === 'fixed', header);
        { const wide = await pageWider(); check('home page is not wider than the window', !wide, wide); }
        const phone = await box('#header-phone-number');
        check('phone number is written out in the top bar', onScreen(phone), phone);
        check('"leave details" button is in the top bar', onScreen(await box('#lead-open-btn')));

        const tabs = await page.evaluate(() => Array.from(document.querySelectorAll('.tabbar .tab')).map((t) => ({ id: t.id, shown: getComputedStyle(t).display !== 'none' && t.getBoundingClientRect().width > 0 })));
        check('phone tabs are hidden; only "my list" stays', tabs.filter((t) => t.shown).map((t) => t.id).join() === 'favorites-btn', tabs);
        const list = await box('#favorites-btn');
        check('"my list" button is on screen and can be clicked', onScreen(list) && (await tappable('#favorites-btn')), list);
        await page.click('#favorites-btn');
        await page.waitForTimeout(450);
        const panel = { open: await page.evaluate(() => document.getElementById('favorites-panel').classList.contains('active')), box: await box('#favorites-panel'), close: await tappable('#close-panel') };
        check('a click on "my list" opens the list on screen, with its close button', panel.open && onScreen(panel.box) && panel.close, panel);
        await page.click('#close-panel');
        await page.waitForTimeout(400);
        const a11y = await box('#accessibility-btn');
        check('accessibility button is on screen and can be clicked', onScreen(a11y) && (await tappable('#accessibility-btn')), a11y);
        check('accessibility button sits at the same height as "my list" (no phone tab bar to clear)', Math.abs(a11y.bottom - list.bottom) <= 4, { a11y: a11y.bottom, list: list.bottom });
        check('accessibility button and "my list" do not overlap', a11y.right <= list.left || list.right <= a11y.left || a11y.bottom <= list.top || list.bottom <= a11y.top, { a11y, list });

        await page.click('.mobile-menu-btn');
        await page.waitForTimeout(250);
        const menu = await box('#mobile-nav');
        check('menu opens on screen, under the top bar', onScreen(menu) && menu.top >= header.bottom - 2, { menu, header });
        const menuBtn = await box('.header .mobile-menu-btn');
        const logo = await box('.header .logo');
        check('top bar in Hebrew order: the menu at the right end, the logo at the left end', menuBtn.left >= logo.right && header.right - menuBtn.right <= 12 && logo.left - header.left <= 24, { menuBtn, logo, header });
        check('the menu opens on the side of its button (the right)', Math.abs(menu.right - header.right) <= 12 && menu.width <= 400, { menu, header });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);

        await page.evaluate(() => window.scrollTo(0, 0));
        const columns = await page.evaluate(() => { showProducts(null, null); const tops = Array.from(document.querySelectorAll('#products-grid .product-card')).slice(0, 8).map((c) => Math.round(c.getBoundingClientRect().top)); return tops.filter((t) => t === tops[0]).length; });
        check('product list shows four products in a row', columns === 4, columns);
        { const wide = await pageWider(); check('product list is not wider than the window', !wide, wide); }
        // the picture's own slide carries the tile colour, so a white photo background keeps
        // blending into the tile after the arrows moved the pictures
        await page.waitForSelector('#products-grid .product-image.has-multiple .carousel-arrow', { state: 'attached', timeout: 10000 });
        const slide = await page.evaluate(() => {
            const tile = document.querySelector('#products-grid .product-image.has-multiple');
            tile.querySelector('.carousel-arrow.next').click();
            const s = tile.querySelector('.product-image-slide');
            return { slide: getComputedStyle(s).backgroundColor, tile: getComputedStyle(tile).backgroundColor, blend: getComputedStyle(s.querySelector('img')).mixBlendMode, moved: tile.querySelector('.product-image-carousel').style.transform };
        });
        check('card picture: the slide itself has the tile colour (white photo backgrounds keep blending after the arrows)', slide.slide === slide.tile && slide.slide === 'rgb(245, 245, 247)' && slide.blend === 'multiply' && slide.moved !== '', slide);
        const arrow = await page.evaluate(() => getComputedStyle(document.querySelector('#products-grid .product-image.has-multiple .carousel-arrow')).opacity);
        await page.hover('#products-grid .product-card:has(.product-image.has-multiple)');
        await page.waitForTimeout(350);
        const arrowOver = await page.evaluate(() => getComputedStyle(document.querySelector('#products-grid .product-card:hover .carousel-arrow')).opacity);
        check('card arrows wait for the mouse: hidden at rest, shown over the card', arrow === '0' && arrowOver === '1', { arrow, arrowOver });

        await page.evaluate(() => openProductModal(products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן')));
        await page.evaluate(() => Promise.all(document.querySelector('.product-modal').getAnimations().map((a) => a.finished.catch(() => {}))));
        await page.waitForTimeout(120);
        const win = { close: await box('#modal-close'), add: await box('#modal-content .modal-favorite-btn'), price: await box('#modal-dynamic-price'), image: await box('#modal-content .modal-product-image'), info: await box('#modal-content .modal-product-info') };
        check('product window: close button, add button and price are on screen', onScreen(win.close) && onScreen(win.add) && onScreen(win.price), win);
        check('product window: a click really reaches the close button and the add button', (await tappable('#modal-close')) && (await tappable('#modal-content .modal-favorite-btn')));
        check('product window: picture and details side by side', win.image.left >= win.info.right - 1 || win.info.left >= win.image.right - 1, { image: win.image, info: win.info });
        const windowSlide = await page.evaluate(() => getComputedStyle(document.querySelector('#modal-content .modal-image-slide')).backgroundColor);
        check('product window picture: the slide has the tile colour too', windowSlide === 'rgb(245, 245, 247)', windowSlide);
        await page.evaluate(() => closeProductModal());

        check('no page errors', errors.length === 0, errors);
        await context.close();
    } catch (e) {
        check('check script ran to the end', false, String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
    } finally {
        await browser.close();
    }
    h.finish();
})();
