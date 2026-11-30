// The redesigned shell on a phone: fixed glass top bar, menu that opens over the page,
// bottom tab bar, product window with a buy bar, subcategory chips, accessibility button.
// What the site did before the redesign is covered by the other check files; this file
// covers what the new design added or moved (and spec items 6, 7, 8, 9, 10, 14, 20 that
// the new design settles).
const h = require('./_harness');

// The host rewrites links between the site's own pages when it publishes ("index.html" becomes
// "/", "about.html" becomes "/about"); both forms lead to the same page.
const leadsTo = (href, file) => href === file || href === '/' + file.replace(/\.html$/, '').replace(/^index$/, '');

h.run(async (newPage) => {
    let page = await newPage();
    await h.openSite(page);
    const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));

    const box = (sel) => page.evaluate((s) => {
        const el = document.querySelector(s);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height), display: cs.display, visibility: cs.visibility, position: cs.position };
    }, sel);
    const shown = (b) => !!b && b.display !== 'none' && b.visibility !== 'hidden' && b.width > 0 && b.height > 0;
    const onScreen = (b) => shown(b) && b.top >= 0 && b.bottom <= vp.h && b.left >= 0 && b.right <= vp.w;
    const apart = (a, b) => !a || !b || a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right;
    // html and body hide sideways overflow, so the width of the page can never show it:
    // every visible element is measured against the screen instead. Rows that scroll sideways
    // on purpose (pictures, chips) and things parked off screen are left out.
    const pageWider = () => page.evaluate(() => {
        if (document.documentElement.scrollWidth > window.innerWidth) return ['the page itself'];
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
    // true when a tap in the middle of the element really reaches it (nothing lies on top)
    const tappable = (sel) => page.evaluate((s) => {
        const el = document.querySelector(s);
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!under && (under === el || el.contains(under));
    }, sel);
    const state = () => page.evaluate(() => ({
        view: currentView, category: currentCategoryId, sub: currentSubcategoryId, bodyView: document.body.dataset.view || null,
        scrollY: Math.round(window.scrollY),
        tabs: Array.from(document.querySelectorAll('.tabbar .tab')).filter((t) => t.getAttribute('aria-current') === 'page').map((t) => t.id)
    }));
    const settle = (ms = 250) => page.waitForTimeout(ms);
    // waits until the opening movement of a window has ended (a busy machine can delay it)
    const landed = async (sel) => { await page.evaluate((s) => Promise.all(document.querySelector(s).getAnimations().map((a) => a.finished.catch(() => {}))), sel); await page.waitForTimeout(120); };

    // ---------- home: the product sample is named as a sample (spec item 5) ----------
    const countText = () => page.evaluate(() => Array.from(document.querySelector('.products-count').childNodes).filter((n) => n.nodeType === 3 || getComputedStyle(n).display !== 'none').map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim());
    const homeHead = { title: await page.evaluate(() => document.getElementById('current-category').textContent.trim()), count: await countText(), total: await page.evaluate(() => products.filter((p) => !p.hidden).length) };
    h.check('home: the sample is called "selected products" and the number is the whole catalogue', homeHead.title === 'מוצרים נבחרים' && homeHead.count === 'מתוך ' + homeHead.total + ' מוצרים בקטלוג', homeHead);

    const bigTile = await page.evaluate(() => {
        const info = document.querySelector('#categories-grid .category-card .category-info');
        const last = info.querySelector('.category-cta').getBoundingClientRect();
        const box = info.getBoundingClientRect();
        return { cta: getComputedStyle(info.querySelector('.category-cta')).display, textEnds: Math.round(last.bottom), boxEnds: Math.round(box.bottom), image: getComputedStyle(info).backgroundImage };
    });
    h.check('first category tile: all its text sits on the solid white part, above the fade', bigTile.cta !== 'none' && bigTile.textEnds <= bigTile.boxEnds - 44 && /calc\(100% - 46px\)/.test(bigTile.image), bigTile);

    // ---------- top bar: stays on screen (spec item 6) ----------
    let header = await box('.header');
    h.check('top bar is fixed and on screen when the page opens', onScreen(header) && header.position === 'fixed', header);
    const painted = await page.evaluate(() => ['.header', '.tabbar'].map((sel) => { const cs = getComputedStyle(document.querySelector(sel)); const a = cs.backgroundColor.match(/[\d.]+/g).map(Number); return { sel, alpha: a.length < 4 ? 1 : a[3], opacity: Number(cs.opacity) }; }));
    h.check('top bar and tab bar have a real background (text behind them does not show through as is)', painted.every((x) => x.alpha >= 0.6 && x.opacity === 1), painted);
    const barOrder = await page.evaluate(() => {
        const bar = document.querySelector('.header').getBoundingClientRect();
        const menu = document.querySelector('.header .mobile-menu-btn').getBoundingClientRect();
        const logo = document.querySelector('.header .logo').getBoundingClientRect();
        // every control of the bar that can be seen, in the order the keyboard reaches them
        const stops = Array.from(document.querySelectorAll('.header a, .header button')).filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden').map((el) => ({ what: el.id || el.className.split(' ')[0], right: Math.round(el.getBoundingClientRect().right) }));
        return { menuFromRight: Math.round(bar.right - menu.right), logoFromLeft: Math.round(logo.left - bar.left), menuRightOfLogo: menu.left >= logo.right, stops };
    });
    h.check('top bar in Hebrew order: the menu at the right end, the logo at the left end', barOrder.menuRightOfLogo && barOrder.menuFromRight >= 0 && barOrder.menuFromRight <= 12 && barOrder.logoFromLeft >= 0 && barOrder.logoFromLeft <= 24, barOrder);
    h.check('the keyboard walks the top bar from right to left, menu first and logo last', barOrder.stops.length >= 3 && barOrder.stops[0].what === 'mobile-menu-btn' && barOrder.stops[barOrder.stops.length - 1].what === 'logo' && barOrder.stops.every((x, i) => i === 0 || x.right < barOrder.stops[i - 1].right), barOrder.stops);
    const heroTop = await page.evaluate(() => Math.round(document.getElementById('hero-subtitle').getBoundingClientRect().top));
    h.check('the top bar does not cover the start of the page', heroTop >= header.bottom, { heroTop, header });
    // the logo already says the shop's name: the home page does not write it again in big letters
    const seen = (id) => page.evaluate((x) => { const el = document.getElementById(x); const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { text: el.textContent.trim(), shown: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 4 && r.height > 4, size: parseFloat(cs.fontSize), tag: el.tagName }; }, id);
    // what the owner wrote in the real admin panel is kept aside and put back at the end;
    // the checks below run on texts they set themselves, so they do not depend on it
    const ownerTexts = await page.evaluate(() => ({ heroTitle: document.querySelector('.hero').classList.contains('has-title') ? document.getElementById('hero-title').textContent : 'Glasseria', heroSubtitle: document.getElementById('hero-subtitle').textContent }));
    await page.evaluate(() => applyHeroSettings({ heroTitle: 'Glasseria', heroSubtitle: 'בחרו את המוצרים האהובים עליכם ושלחו אלינו' }));
    let headline = { title: await seen('hero-title'), sentence: await seen('hero-subtitle') };
    h.check('home page: the shop name is not written again under the logo; the sentence below it is shown', headline.title.tag === 'H1' && headline.title.text !== '' && !headline.title.shown && headline.sentence.shown && headline.sentence.text.length > 10 && headline.sentence.size >= 18, headline);
    const forReaders = await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('hero-title')); return { display: cs.display, visibility: cs.visibility, headings: document.querySelectorAll('main h1').length }; });
    h.check('the hidden shop name is still the page heading for screen readers (hidden from the eye only)', forReaders.display !== 'none' && forReaders.visibility === 'visible' && forReaders.headings === 1, forReaders);
    // what is saved in the admin panel really reaches the page (headline, sentence, banner)
    const wired = await page.evaluate(async () => {
        const realDoc = settingsCollection.doc;
        settingsCollection.doc = () => ({ onSnapshot: (cb) => { cb({ exists: true, data: () => ({ heroTitle: 'כותרת מהפאנל', heroSubtitle: 'משפט מהפאנל', bannerVisible: true, bannerText: 'הודעה מהפאנל', contactPhone: '03-1234567' }) }); return () => {}; } });
        loadSiteSettings();
        settingsCollection.doc = realDoc;
        await new Promise((r) => setTimeout(r, 100));
        const banner = document.getElementById('site-banner');
        const out = { title: document.getElementById('hero-title').textContent, shown: document.querySelector('.hero').classList.contains('has-title'), sentence: document.getElementById('hero-subtitle').textContent, banner: banner.style.display !== 'none' ? banner.textContent : null, phone: document.getElementById('header-phone-number').textContent };
        banner.style.display = 'none';
        applyContactSettings({});
        return out;
    });
    h.check('settings saved in the admin panel reach the page: headline, sentence, banner, phone', wired.title === 'כותרת מהפאנל' && wired.shown && wired.sentence === 'משפט מהפאנל' && wired.banner === 'הודעה מהפאנל' && wired.phone === '03-1234567', wired);
    await page.evaluate(() => applyHeroSettings({ heroTitle: 'זכוכית. בדיוק במידה.', heroSubtitle: 'בוחרים מוצרים ושולחים לנו בוואטסאפ.' }));
    headline = { title: await seen('hero-title'), sentence: await seen('hero-subtitle') };
    h.check('a real headline written in the admin panel is shown in big letters, with the sentence under it', headline.title.shown && headline.title.text === 'זכוכית. בדיוק במידה.' && headline.title.size >= 30 && headline.sentence.shown && headline.sentence.text === 'בוחרים מוצרים ושולחים לנו בוואטסאפ.' && headline.sentence.size < headline.title.size, headline);
    await page.evaluate(() => applyHeroSettings({ heroTitle: 'Glasseria', heroSubtitle: 'בחרו את המוצרים האהובים עליכם ושלחו אלינו' }));
    headline = { title: await seen('hero-title'), sentence: await seen('hero-subtitle') };
    await page.evaluate(() => { applyHeroSettings({ heroTitle: 'כותרת זמנית', heroSubtitle: 'משפט זמני' }); applyHeroSettings({ heroTitle: '', heroSubtitle: '' }); });
    const cleared = { title: await seen('hero-title'), sentence: await seen('hero-subtitle') };
    h.check('headline and sentence cleared in the admin panel: both go back to the texts of the page at once', !cleared.title.shown && cleared.title.text === 'Glasseria' && cleared.sentence.shown && cleared.sentence.text === 'בוחרים מוצרים ושולחים לנו בוואטסאפ.', cleared);
    await page.evaluate(() => applyHeroSettings({ heroTitle: 'Glasseria', heroSubtitle: 'בחרו את המוצרים האהובים עליכם ושלחו אלינו' }));
    h.check('back to the shop name alone: the big headline goes away again, the sentence stays', !headline.title.shown && headline.sentence.shown && headline.sentence.text === 'בחרו את המוצרים האהובים עליכם ושלחו אלינו', headline);
    // a real headline is a home-page thing: inside a category it steps aside with the sentence
    const inCategory = await page.evaluate(async () => {
        applyHeroSettings({ heroTitle: 'זכוכית. בדיוק במידה.', heroSubtitle: 'בוחרים מוצרים' });
        const c = categories.find((cat) => products.some((p) => p.categoryId === cat.id && !p.hidden));
        showProductsWithoutHistory(c.id, null);
        const out = { title: getComputedStyle(document.getElementById('hero-title')).display, sentence: getComputedStyle(document.getElementById('hero-subtitle')).display };
        showCategoriesView();
        return out;
    });
    h.check('inside a category a real headline and its sentence are both put away', inCategory.title === 'none' && inCategory.sentence === 'none', inCategory);
    await page.evaluate((texts) => applyHeroSettings(texts), ownerTexts);
    await page.evaluate(() => window.scrollTo(0, 1500));
    await settle();
    header = await box('.header');
    h.check('top bar is still on screen after scrolling far down', onScreen(header) && header.top <= 30, header);
    { const wide = await pageWider(); h.check('home page is not wider than the screen', !wide, wide); }

    // ---------- menu: opens over the page, wherever the visitor is ----------
    await page.click('.mobile-menu-btn');
    await settle();
    let menu = await box('#mobile-nav');
    let expanded = await page.evaluate(() => document.querySelector('.mobile-menu-btn').getAttribute('aria-expanded'));
    h.check('menu opens on screen even after scrolling', onScreen(menu) && menu.top >= header.bottom - 2, { menu, header });
    h.check('menu button tells a screen reader the menu is open', expanded === 'true', expanded);
    { const wide = await pageWider(); h.check('page with the menu open is not wider than the screen', !wide, wide); }
    // a tap outside closes the menu and does nothing else (no product opens behind it).
    // On a phone the menu is as wide as the screen, so "outside" is the narrow strip beside it.
    await page.mouse.click(4, menu.top + 40);
    await settle();
    let after = await page.evaluate(() => ({ open: document.getElementById('mobile-nav').classList.contains('active'), product: document.getElementById('product-modal').classList.contains('active'), view: currentView, expanded: document.querySelector('.mobile-menu-btn').getAttribute('aria-expanded') }));
    h.check('a tap outside the menu closes it and opens nothing', !after.open && !after.product && after.view === 'categories' && after.expanded === 'false', after);
    await page.click('.mobile-menu-btn');
    await settle();
    await page.keyboard.press('Escape');
    await settle();
    await page.focus('.mobile-menu-btn');
    await page.keyboard.press('Enter');
    await settle();
    after = await page.evaluate(() => ({ open: document.getElementById('mobile-nav').classList.contains('active'), first: document.activeElement === document.querySelector('#mobile-nav .nav-link'), text: document.activeElement ? document.activeElement.textContent.trim() : '' }));
    h.check('keyboard: opening the menu puts the cursor on its first row', after.open && after.first && after.text === 'הכל', after);
    await page.keyboard.press('Tab');
    await page.evaluate(() => redrawNavigation()); // what a background update of the categories does
    after = await page.evaluate(() => ({ open: document.getElementById('mobile-nav').classList.contains('active'), inside: document.getElementById('mobile-nav').contains(document.activeElement), row: Array.from(document.querySelectorAll('#mobile-nav .nav-link')).indexOf(document.activeElement) }));
    h.check('menu drawn again while the cursor is on its second row: the cursor stays on that row', after.open && after.inside && after.row === 1, after);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await settle();
    after = await page.evaluate(() => ({ open: document.getElementById('mobile-nav').classList.contains('active'), onButton: document.activeElement === document.querySelector('.mobile-menu-btn') }));
    h.check('keyboard: Shift+Tab from the first row returns to the menu button, menu still open', after.open && after.onButton, after);
    await page.keyboard.press('Enter');
    await settle();
    await page.keyboard.press('Enter');
    await settle();
    await page.keyboard.press('Escape');
    await settle();
    after = await page.evaluate(() => ({ open: document.getElementById('mobile-nav').classList.contains('active'), focus: document.activeElement === document.querySelector('.mobile-menu-btn') }));
    h.check('Escape closes the menu and the cursor returns to the menu button', !after.open && after.focus, after);
    await page.click('.mobile-menu-btn');
    await settle();
    await page.focus('#mobile-nav .nav-callback');
    await page.keyboard.press('Tab');
    await settle();
    after = await page.evaluate(() => ({ open: document.getElementById('mobile-nav').classList.contains('active'), focusInside: document.getElementById('mobile-nav').contains(document.activeElement) }));
    h.check('keyboard: Tab past the last row of the menu closes the menu (it does not stay open behind the cursor)', !after.open && !after.focusInside, after);
    await page.evaluate(() => window.scrollTo(0, 0));

    // ---------- bottom tab bar ----------
    const tabbar = await box('.tabbar');
    const labels = await page.evaluate(() => Array.from(document.querySelectorAll('.tabbar .tab')).map((t) => ({ id: t.id, text: (t.querySelector('.tab-label') || { textContent: '' }).textContent.trim(), height: Math.round(t.getBoundingClientRect().height), width: Math.round(t.getBoundingClientRect().width) })));
    h.check('tab bar is fixed at the bottom of the screen', onScreen(tabbar) && tabbar.position === 'fixed' && tabbar.bottom > vp.h - 60, tabbar);
    h.check('four tabs: home, categories, search, my list', JSON.stringify(labels.map((l) => l.text)) === JSON.stringify(['בית', 'קטגוריות', 'חיפוש', 'הרשימה שלי']) && labels[3].id === 'favorites-btn', labels);
    h.check('every tab is big enough to tap', labels.every((l) => l.height >= 44 && l.width >= 44), labels);
    // worst case for text on a see-through bar: a black picture behind it
    const overBlack = (barSel, textSel) => page.evaluate(([b, x]) => {
        const lum = (r, g, bl) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl); };
        const bar = getComputedStyle(document.querySelector(b)).backgroundColor.match(/[\d.]+/g).map(Number);
        const alpha = bar.length < 4 ? 1 : bar[3];
        const bg = lum(bar[0] * alpha, bar[1] * alpha, bar[2] * alpha);
        const el = document.querySelector(x);
        if (!el) return { missing: x };
        const fg = getComputedStyle(el).color.match(/[\d.]+/g).map(Number);
        const text = lum(fg[0], fg[1], fg[2]);
        return { alpha, ratio: Math.round(((Math.max(bg, text) + 0.05) / (Math.min(bg, text) + 0.05)) * 100) / 100 };
    }, [barSel, textSel]);
    const tabText = await overBlack('.tabbar', '.tabbar .tab:not([aria-current]) .tab-label');
    h.check('tab labels stay readable (4.5 and up) even over a black picture', tabText.ratio >= 4.5, tabText);
    let s = await state();
    h.check('home screen: body says "categories" and the home tab is marked', s.bodyView === 'categories' && JSON.stringify(s.tabs) === '["tab-home"]', s);

    // my list: the badge shows only when something is listed
    let badge = await page.evaluate(() => { const el = document.getElementById('favorites-count'); return { text: el.textContent.trim(), shown: getComputedStyle(el).display !== 'none' }; });
    h.check('empty list: no badge on the tab', !badge.shown, badge);
    await page.evaluate(() => { const p = products.find((x) => !(x.sizes || []).length && !(x.colors || []).length && !x.hidden && !x.outOfStock); addToFavorites(p.id, null, null, null); });
    badge = await page.evaluate(() => { const el = document.getElementById('favorites-count'); return { text: el.textContent.trim(), shown: getComputedStyle(el).display !== 'none' }; });
    h.check('one product listed: the badge shows 1', badge.shown && badge.text === '1', badge);
    await page.click('#favorites-btn');
    await settle(450);
    let panel = await page.evaluate(() => ({ open: document.getElementById('favorites-panel').classList.contains('active'), rows: document.querySelectorAll('#favorites-list .favorite-item').length }));
    h.check('the "my list" tab opens the list', panel.open && panel.rows === 1, panel);
    // keyboard: the cursor moves into the list when it opens and returns to the tab when it closes
    await page.evaluate(() => closeFavoritesPanel());
    await settle(400);
    const shut = await page.evaluate(() => getComputedStyle(document.getElementById('favorites-panel')).visibility);
    h.check('closed list is out of reach of the keyboard and of screen readers', shut === 'hidden', shut);
    await page.focus('#favorites-btn');
    await page.keyboard.press('Enter');
    await settle(450);
    let focusAt = await page.evaluate(() => ({ id: document.activeElement && document.activeElement.id, open: document.getElementById('favorites-panel').classList.contains('active'), seen: getComputedStyle(document.getElementById('favorites-panel')).visibility }));
    h.check('keyboard: opening "my list" puts the cursor on its close button', focusAt.open && focusAt.seen === 'visible' && focusAt.id === 'close-panel', focusAt);
    await page.keyboard.press('Escape');
    await settle(450);
    focusAt = await page.evaluate(() => ({ id: document.activeElement && document.activeElement.id, open: document.getElementById('favorites-panel').classList.contains('active') }));
    h.check('keyboard: Escape closes the list and the cursor returns to the "my list" tab', !focusAt.open && focusAt.id === 'favorites-btn', focusAt);
    await page.evaluate(() => openFavoritesPanel());
    await settle(450);
    const listRow = await page.evaluate(() => { const n = document.querySelector('#favorites-list .favorite-item-name'); const q = document.querySelector('#favorites-list .qty-btn').getBoundingClientRect(); return { wrap: getComputedStyle(n).whiteSpace, qty: Math.round(Math.min(q.width, q.height)) }; });
    h.check('list row: a long name may take a second line, and the quantity buttons are 44px', listRow.wrap !== 'nowrap' && listRow.qty >= 44, listRow);
    { const wide = await pageWider(); h.check('page with the list open is not wider than the screen', !wide, wide); }
    const waButton = await page.evaluate(() => getComputedStyle(document.getElementById('btn-whatsapp')).backgroundColor);
    h.check('WhatsApp button is the darker, readable green (spec item 10)', waButton === 'rgb(11, 122, 83)', waButton);
    await page.evaluate(() => { closeFavoritesPanel(); clearFavorites(); });
    await settle(400);

    // home / categories / search tabs
    const plainCategory = await page.evaluate(() => { const c = categories.find((cat) => !subcategories.some((x) => x.categoryId === cat.id) && products.some((p) => p.categoryId === cat.id && !p.hidden)); return c ? c.id : null; });
    // ---------- every screen the visitor opens starts at its top (spec item 4) ----------
    await page.evaluate(() => window.scrollTo({ top: 700, behavior: 'instant' }));
    await settle(200);
    await page.evaluate((id) => handleCategoryClick(id), plainCategory);
    await settle(400);
    let landing = { y: await page.evaluate(() => Math.round(window.scrollY)), back: await box('#products-back-btn'), title: await box('#current-category'), header: await box('.header') };
    h.check('a category opened from far down the home page starts at its top, back link and title on screen', landing.y === 0 && onScreen(landing.back) && onScreen(landing.title) && landing.back.top >= landing.header.bottom, landing);
    await page.evaluate(() => window.scrollTo(0, 600));
    await settle(800); // the page scrolls smoothly; let it arrive before going on
    s = await state();
    h.check('inside a category: body says "products" and the categories tab is marked', s.view === 'products' && s.bodyView === 'products' && JSON.stringify(s.tabs) === '["tab-categories"]', s);
    let hero = await page.evaluate(() => ({ title: getComputedStyle(document.getElementById('hero-subtitle')).display !== 'none', search: (() => { const r = document.getElementById('site-search-input').getBoundingClientRect(); return r.width > 150 && r.height >= 44; })() }));
    h.check('inside a category the opening sentence of the home page is gone and the search field stays', !hero.title && hero.search, hero);
    { const wide = await pageWider(); h.check('product list is not wider than the screen', !wide, wide); }
    const listCount = await countText();
    h.check('inside a category the count is the plain number of products in it', /^\d+( מתוך \d+)? מוצרים$/.test(listCount), listCount);
    await page.click('#tab-home');
    await settle(400);
    s = await state();
    h.check('home tab: back on the home screen, at its top', s.view === 'categories' && s.scrollY === 0 && JSON.stringify(s.tabs) === '["tab-home"]', s);
    hero = await page.evaluate(() => ({ title: getComputedStyle(document.getElementById('hero-subtitle')).display !== 'none' }));
    h.check('home screen shows its opening sentence again', hero.title, hero);
    await page.goBack();
    await settle(400);
    s = await state();
    h.check('Back after the home tab returns to the category', s.view === 'products' && s.category === plainCategory, s);
    // tapped while the page is still gliding (a smooth scroll in progress): still ends at the very top
    const gliding = await page.evaluate(() => new Promise((done) => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        setTimeout(() => {
            window.scrollTo(0, 600); // smooth, by the stylesheet
            const t0 = Date.now();
            const whenMoving = () => {
                if (window.scrollY < 20 && Date.now() - t0 < 2000) return requestAnimationFrame(whenMoving);
                const midWay = Math.round(window.scrollY);
                document.getElementById('tab-home').click();
                setTimeout(() => done({ midWay, end: Math.round(window.scrollY), view: currentView }), 700);
            };
            whenMoving();
        }, 300);
    }));
    h.check('home tab tapped in the middle of a smooth scroll still ends at the top', gliding.midWay > 0 && gliding.end === 0 && gliding.view === 'categories', gliding);
    await page.goBack();
    await settle(400);
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
    await page.click('#tab-categories');
    await settle(500);
    s = await state();
    const catsTop = await page.evaluate(() => Math.round(document.getElementById('categories').getBoundingClientRect().top));
    const barBottom = (await box('.header')).bottom;
    h.check('categories tab: home screen with the categories at the top of the screen, just below the top bar', s.view === 'categories' && catsTop >= barBottom && catsTop <= barBottom + 40, { s, catsTop, barBottom });
    await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }));
    await page.click('#tab-search');
    await settle(400);
    const focus = await page.evaluate(() => ({ id: document.activeElement ? document.activeElement.id : null }));
    const field = await box('#site-search-input');
    h.check('search tab: the cursor is in the search field and the field is on screen', focus.id === 'site-search-input' && onScreen(field), { focus, field });
    await page.fill('#site-search-input', 'מאליבו');
    await settle(500);
    s = await state();
    h.check('search results: the search tab is marked', s.view === 'products' && JSON.stringify(s.tabs) === '["tab-search"]', s);
    await page.fill('#site-search-input', 'אבגדהוזחטיכלמנסעפצקרשתאבגדהוזחטיכלמנסעפצקרשתאבגדהוזחטיכלמנס');
    await settle(500);
    { const wide = await pageWider(); h.check('a search for one very long word with no results stays inside the screen', !wide, wide); }
    await page.evaluate(() => { document.getElementById('site-search-input').blur(); showCategoriesView(); pushHistoryState('categories'); window.scrollTo(0, 0); });
    await settle();
    await page.click('#header-search-btn');
    await settle(300);
    h.check('search button in the top bar puts the cursor in the search field', (await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'site-search-input');
    await page.evaluate(() => document.getElementById('site-search-input').blur());

    // nothing at the end of the page hides behind the tab bar
    await page.evaluate(() => document.getElementById('view-all-btn').scrollIntoView({ block: 'center', behavior: 'instant' }));
    await settle();
    h.check('"view all products" button can be tapped (not under a bar)', await tappable('#view-all-btn'));
    await page.click('#view-all-btn');
    await settle(400);
    landing = { y: await page.evaluate(() => Math.round(window.scrollY)), title: await box('#current-category'), text: await page.evaluate(() => document.getElementById('current-category').textContent.trim()), view: await page.evaluate(() => currentView) };
    h.check('"view all products" opens the list at its top, heading on screen', landing.view === 'products' && landing.text === 'כל המוצרים' && landing.y === 0 && onScreen(landing.title), landing);
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
    await settle(200);
    await page.evaluate(() => document.getElementById('products-back-btn').click());
    await settle(400);
    landing = { y: await page.evaluate(() => Math.round(window.scrollY)), view: await page.evaluate(() => currentView) };
    h.check('the back link returns to the home page at its top', landing.view === 'categories' && landing.y === 0, landing);
    await page.evaluate(() => document.getElementById('view-all-btn').scrollIntoView({ block: 'center', behavior: 'instant' }));
    await settle();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await settle(400);
    const lastLink = await page.evaluate(() => { const links = document.querySelectorAll('.footer a'); const r = links[links.length - 1].getBoundingClientRect(); return { bottom: Math.round(r.bottom), top: Math.round(r.top) }; });
    const bar = await box('.tabbar');
    h.check('at the end of the page the last footer link is above the tab bar', lastLink.bottom <= bar.top, { lastLink, bar });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await settle(200);
    const reached = await page.evaluate(async () => {
        const out = [];
        for (const a of Array.from(document.querySelectorAll('.footer a'))) {
            a.focus();
            await new Promise((r) => setTimeout(r, 900)); // the page glides to the link
            const r = a.getBoundingClientRect();
            out.push({ text: a.textContent.trim().slice(0, 14), bottom: Math.round(r.bottom) });
        }
        document.activeElement.blur();
        return out;
    });
    h.check('keyboard: every footer link comes to rest above the tab bar', reached.every((x) => x.bottom <= bar.top), { reached, barTop: bar.top });

    // ---------- footer text is readable on its background ----------
    const footer = await page.evaluate(() => {
        const lum = (rgb) => { const m = rgb.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
        const bg = lum(getComputedStyle(document.querySelector('.footer')).backgroundColor);
        const worst = Array.from(document.querySelectorAll('.footer a, .footer p, .footer .footer-brand, .footer .footer-contact-link')).map((el) => { const fg = lum(getComputedStyle(el).color); const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05); return { text: el.textContent.trim().slice(0, 30), ratio: Math.round(ratio * 100) / 100 }; }).sort((a, b) => a.ratio - b.ratio)[0];
        return worst;
    });
    h.check('every footer text has enough contrast (4.5 and up)', footer.ratio >= 4.5, footer);

    // ---------- accessibility button ----------
    await page.evaluate(() => window.scrollTo(0, 700));
    await settle();
    const a11y = await box('#accessibility-btn');
    h.check('accessibility button is on screen and big enough', onScreen(a11y) && a11y.width >= 44 && a11y.height >= 44, a11y);
    h.check('accessibility button does not sit on the tab bar or the top bar', apart(a11y, await box('.tabbar')) && apart(a11y, await box('.header')), { a11y });
    h.check('accessibility button can really be tapped', await tappable('#accessibility-btn'));
    h.check('accessibility button is on the left, away from the list button (spec item 8)', a11y.right <= vp.w / 2, a11y);
    await page.click('#accessibility-btn');
    await settle(450);
    const a11yPanel = await box('#accessibility-panel');
    const a11yOpen = await page.evaluate(() => document.getElementById('accessibility-panel').classList.contains('active'));
    h.check('accessibility panel opens fully on screen', a11yOpen && onScreen(a11yPanel), a11yPanel);
    h.check('accessibility panel: the cursor moves to its close button when it opens', (await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'accessibility-close');
    await page.click('#accessibility-close');
    await settle(400);
    await page.evaluate(() => window.scrollTo(0, 0));

    // ---------- product cards (spec items 14 and 7) ----------
    const card = await page.evaluate(() => {
        const heart = document.querySelector('.product-card .favorite-btn').getBoundingClientRect();
        const px = (sel) => parseFloat(getComputedStyle(document.querySelector(sel)).fontSize);
        return { heartW: Math.round(heart.width), heartH: Math.round(heart.height), name: px('.product-card .product-name'), sku: px('.product-card .product-sku') };
    });
    h.check('heart on a card has a tap area of 44px and up', card.heartW >= 44 && card.heartH >= 44, card);
    h.check('card text is readable: name 14px and up, SKU 13px and up', card.name >= 14 && card.sku >= 13, card);
    const typeLine = await page.evaluate(() => {
        const make = (type) => createProductCard({ id: 'fx-type', name: 'בדיקת סוג', sku: 'ABC 12', type, price: 10 }, false, true);
        return { repeat: !!make('abc12').querySelector('.product-type'), real: (make('פינתי').querySelector('.product-type') || { textContent: '' }).textContent.trim() };
    });
    h.check('card: a type that repeats the SKU is not shown; a real type is', !typeLine.repeat && typeLine.real === 'פינתי', typeLine);
    const fit = await page.evaluate(async () => {
        const picture = (w, hgt) => { const c = document.createElement('canvas'); c.width = w; c.height = hgt; c.getContext('2d').fillRect(0, 0, w, hgt); return c.toDataURL('image/png'); };
        // the pictures are put in at once (not on the next frame), so the check does not depend on how busy the machine is
        const cardFor = (src) => { const el = createProductCard({ id: 'fx-fit', name: 'בדיקת תמונה', sku: 'FIT', price: 10, images: [src] }, false, true); productCarousel.initCardCarousel(el, [src]); return el; };
        const out = {};
        for (const [key, w, hgt] of [['square', 300, 300], ['tall', 150, 400], ['wide', 400, 150]]) {
            const el = cardFor(picture(w, hgt));
            el.style.width = '180px';
            document.body.appendChild(el);
            await new Promise((r) => { const t0 = Date.now(); const wait = () => (el.querySelector('.product-image-slide img') || Date.now() - t0 > 4000) ? r() : setTimeout(wait, 50); wait(); });
            const img = el.querySelector('.product-image-slide img');
            if (!img) { out[key] = { fit: 'no picture', inside: false }; el.remove(); continue; }
            await new Promise((r) => (img.complete ? r() : (img.onload = r, setTimeout(r, 2000))));
            const tile = el.querySelector('.product-image').getBoundingClientRect();
            const box = img.getBoundingClientRect();
            out[key] = { fit: getComputedStyle(img).objectFit, inside: box.left >= tile.left - 1 && box.right <= tile.right + 1 && box.top >= tile.top - 1 && box.bottom <= tile.bottom + 1 };
            el.remove();
        }
        return out;
    });
    h.check('card picture is always shown whole, whatever its shape (never cut)', ['square', 'tall', 'wide'].every((k) => fit[k].fit === 'contain' && fit[k].inside), fit);
    const orange = await page.evaluate(() => { const el = document.createElement('span'); el.className = 'product-badge badge-sale'; document.body.appendChild(el); const bg = getComputedStyle(el).backgroundColor; el.remove(); return bg; });
    h.check('sale badge is the darker, readable orange (spec item 20)', orange === 'rgb(196, 67, 0)', orange);

    // ---------- product window: close and add buttons always on screen (spec item 9) ----------
    await page.evaluate(() => openProductModal(products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן')));
    await landed('.product-modal');
    let win = { close: await box('#modal-close'), add: await box('#modal-content .modal-favorite-btn'), price: await box('#modal-dynamic-price') };
    h.check('product window: close button, add button and price are on screen without scrolling', onScreen(win.close) && onScreen(win.add) && onScreen(win.price), win);
    h.check('product window: add button is big enough to tap', win.add.height >= 44, win.add);
    const barText = await overBlack('.modal-buybar', '#modal-selection-summary');
    h.check('buy bar: the small "chosen so far" line stays readable (4.5 and up) over anything behind the bar', barText.ratio >= 4.5, barText);
    h.check('product window: a tap really reaches the close button and the add button', (await tappable('#modal-close')) && (await tappable('#modal-content .modal-favorite-btn')));
    { const wide = await pageWider(); h.check('product window is not wider than the screen', !wide, wide); }
    let summary = await page.evaluate(() => (document.getElementById('modal-selection-summary') || { textContent: 'missing' }).textContent.trim());
    h.check('buy bar says what is chosen so far (the single colour)', summary === 'לבן', summary);
    await page.evaluate(() => Array.from(document.querySelectorAll('#modal-size-options .size-option')).find((e) => e.textContent.trim() === '100').click());
    summary = await page.evaluate(() => document.getElementById('modal-selection-summary').textContent.trim());
    const priceNow = await page.evaluate(() => document.getElementById('modal-dynamic-price').textContent.replace(/\s+/g, ' ').trim());
    h.check('after choosing a size the buy bar says size and colour, with their price', summary === 'מידה 100 · לבן' && priceNow === '₪1,650', { summary, priceNow });
    const oneLine = await page.evaluate(() => { const el = document.getElementById('modal-dynamic-price'); return { height: Math.round(el.getBoundingClientRect().height), line: parseFloat(getComputedStyle(el).lineHeight) }; });
    h.check('buy bar: "החל מ-" and its price stay on one line', oneLine.height <= oneLine.line * 1.4, oneLine);
    await page.evaluate(() => closeProductModal());
    // a real tap on the add button of a product with nothing to choose adds it; a tap on the round close button closes
    await page.evaluate(() => { clearFavorites(); window.scrollTo({ top: 800, behavior: 'instant' }); });
    await settle(200);
    await page.evaluate(() => openProductModal(products.find((x) => !(x.sizes || []).length && !(x.colors || []).length && !x.hidden && !x.outOfStock && !x.hidePrice)));
    await landed('.product-modal');
    const held = await page.evaluate(() => ({ top: document.body.style.top, y: document.body.dataset.scrollY }));
    h.check('page behind an open window stays where it was (not thrown to its top)', held.y === '800' && held.top === '-800px', held);
    await page.click('#modal-content .modal-favorite-btn');
    await settle(300);
    const tappedAdd = await page.evaluate(() => favorites.length);
    h.check('a real tap on the add button adds the product', tappedAdd === 1, tappedAdd);
    await settle(1900); // the "added" message closes the window by itself
    await page.evaluate(() => openProductModal(products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן')));
    await landed('.product-modal');
    await page.click('#modal-close');
    await settle(300);
    const closed = await page.evaluate(() => ({ open: document.getElementById('product-modal').classList.contains('active'), y: Math.round(window.scrollY) }));
    h.check('a real tap on the close button closes the window and the page is back where it was', !closed.open && closed.y === 800, closed);
    // enlarged picture: opens from the product window, shows its counter, closes with its own button
    await page.evaluate(() => { clearFavorites(); openProductModal(products.filter((x) => !x.hidden && getProductImages(x).length >= 3)[0]); });
    await landed('.product-modal');
    await page.click('#modal-content .modal-product-image');
    await settle(300);
    const big = await page.evaluate(() => ({ open: document.getElementById('image-lightbox').classList.contains('active'), counter: document.getElementById('lightbox-counter').textContent.trim() }));
    const bigClose = await box('#lightbox-close');
    h.check('enlarged picture opens over the product window with a counter and a close button on screen', big.open && /^1 \/ \d+$/.test(big.counter) && onScreen(bigClose) && (await tappable('#lightbox-close')), { big, bigClose });
    await page.click('#lightbox-close');
    await settle(200);
    const afterBig = await page.evaluate(() => ({ lightbox: document.getElementById('image-lightbox').classList.contains('active'), window: document.getElementById('product-modal').classList.contains('active') }));
    h.check('closing the enlarged picture leaves the product window open', !afterBig.lightbox && afterBig.window, afterBig);
    await page.evaluate(() => { closeProductModal(); window.scrollTo({ top: 0, behavior: 'instant' }); });
    const dots = await page.evaluate(async () => {
        const p = products.filter((x) => !x.hidden && getProductImages(x).length >= 4)[0];
        const hit = (list) => list.slice(0, 4).map((d) => { const r = d.getBoundingClientRect(); const under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const dot = under && under.closest('.modal-carousel-dot, .carousel-dot'); return dot ? dot.dataset.index : null; });
        const card = createProductCard(p, false, true);
        card.style.cssText = 'position:fixed;top:120px;left:20px;width:180px;z-index:99999;background:#fff';
        document.body.appendChild(card);
        productCarousel.initCardCarousel(card, getProductImages(p));
        const cardDots = hit(Array.from(card.querySelectorAll('.carousel-dot')));
        card.remove();
        openProductModal(p);
        await new Promise((r) => setTimeout(r, 400));
        await Promise.all(document.querySelector('.product-modal').getAnimations().map((a) => a.finished.catch(() => {})));
        const windowDots = hit(Array.from(document.querySelectorAll('#modal-content .modal-carousel-dot')));
        closeProductModal();
        return { cardDots, windowDots };
    });
    const dotSeen = await page.evaluate(() => { const d = document.createElement('button'); d.className = 'carousel-dot'; document.body.appendChild(d); const a = getComputedStyle(d).backgroundColor.match(/[\d.]+/g).map(Number); d.remove(); return a.length < 4 ? 1 : a[3]; });
    h.check('picture dots that are not the current one are dark enough to see', dotSeen >= 0.5, dotSeen);
    h.check('picture dots: a tap in the middle of a dot reaches that dot (card and product window)', JSON.stringify(dots.cardDots) === '["0","1","2","3"]' && JSON.stringify(dots.windowDots) === '["0","1","2","3"]', dots);
    // the longest product page: scroll to its end
    const longest = await page.evaluate(() => {
        const weight = (p) => String(p.description || '').length + 25 * ((p.sizes || []).length + (p.colors || []).length);
        const p = products.filter((x) => !x.hidden && !x.outOfStock).sort((a, b) => weight(b) - weight(a))[0];
        openProductModal(p);
        return p.name;
    });
    await landed('.product-modal');
    const end = await page.evaluate(() => {
        const area = document.querySelector('#modal-content .modal-product');
        area.scrollTop = area.scrollHeight;
        const info = document.querySelector('#modal-content .modal-product-info');
        const last = info.lastElementChild.getBoundingClientRect();
        const barTop = document.querySelector('#modal-content .modal-buybar').getBoundingClientRect().top;
        return { scrolls: area.scrollHeight > area.clientHeight + 1, lastBottom: Math.round(last.bottom), barTop: Math.round(barTop) };
    });
    win = { close: await box('#modal-close'), add: await box('#modal-content .modal-favorite-btn') };
    h.check('longest product (' + longest + '): buttons stay on screen while the details scroll', onScreen(win.close) && onScreen(win.add), win);
    h.check('longest product: the end of the details is not hidden behind the buy bar', end.lastBottom <= end.barTop + 1, end);
    await page.evaluate(() => closeProductModal());
    const typeInWindow = await page.evaluate(() => {
        const open = (type) => { openProductModal({ id: 'fx-type2', name: 'בדיקת סוג', sku: 'ABC 12', type, price: 10 }); const has = !!document.querySelector('#modal-content .modal-product-type'); closeProductModal(); return has; };
        return { repeat: open('ABC12'), real: open('פינתי') };
    });
    h.check('product window: a type that repeats the SKU is not shown; a real type is', !typeInWindow.repeat && typeInWindow.real, typeInWindow);

    // ---------- "added" message still covers the screen (its look moved to the stylesheet) ----------
    const added = await page.evaluate(async () => {
        showAddedToFavoritesAnimation(null);
        await new Promise((r) => setTimeout(r, 400));
        const el = document.querySelector('.favorites-success-overlay');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { position: getComputedStyle(el).position, covers: r.width >= window.innerWidth && r.height >= window.innerHeight, text: el.textContent.trim(), opacity: getComputedStyle(el).opacity };
    });
    h.check('"added" message covers the screen and says so', !!added && added.position === 'fixed' && added.covers && added.text === 'נוסף למועדפים!' && added.opacity === '1', added);
    await settle(1500);

    // ---------- subcategory chips on the product list ----------
    await page.evaluate(() => {
        categories.push({ id: 'fx-cat', name: 'קטגוריית בדיקה', order: 999 });
        subcategories.push({ id: 'fx-sub1', categoryId: 'fx-cat', name: 'תת א', order: 1 }, { id: 'fx-sub2', categoryId: 'fx-cat', name: 'תת ב', order: 2 });
        products.push({ id: 'fx-c1', name: 'מוצר א1', sku: 'FXA1', price: 100, categoryId: 'fx-cat', subcategoryId: 'fx-sub1' },
            { id: 'fx-c2', name: 'מוצר א2', sku: 'FXA2', price: 100, categoryId: 'fx-cat', subcategoryId: 'fx-sub1' },
            { id: 'fx-c3', name: 'מוצר ב1', sku: 'FXB1', price: 100, categoryId: 'fx-cat', subcategoryId: 'fx-sub2' });
        showCategoriesView();
        pushHistoryState('categories');
    });
    const chips = () => page.evaluate(() => {
        const wrap = document.getElementById('subcategory-chips');
        const list = wrap ? Array.from(wrap.querySelectorAll('.chip')) : [];
        return { shown: !!wrap && getComputedStyle(wrap).display !== 'none' && !wrap.hidden, labels: list.map((c) => c.textContent.trim()), on: list.filter((c) => c.getAttribute('aria-pressed') === 'true').map((c) => c.textContent.trim()), cards: Array.from(document.querySelectorAll('#products-grid .product-name')).map((n) => n.textContent.trim()), title: document.getElementById('current-category').textContent.trim() };
    });
    let c = await chips();
    h.check('home screen: no chips', !c.shown, c);
    await page.evaluate(() => window.scrollTo({ top: 700, behavior: 'instant' }));
    await settle(200);
    await page.evaluate(() => handleCategoryClick('fx-cat'));
    await settle(900);
    s = await state();
    h.check('a category with subcategories still opens its subcategory screen first', s.view === 'subcategories' && s.bodyView === 'subcategories' && JSON.stringify(s.tabs) === '["tab-categories"]', s);
    landing = { back: await box('#back-to-categories'), title: await box('#subcategories-title'), header: await box('.header') };
    h.check('subcategory screen opened from far down the home page: back link and title on screen, below the top bar', onScreen(landing.back) && onScreen(landing.title) && landing.back.top >= landing.header.bottom, landing);
    await page.evaluate(() => document.querySelector('.subcategory-card[data-subcategory="fx-sub1"]').click());
    await settle(400);
    landing = { back: await box('#products-back-btn'), title: await box('#current-category'), header: await box('.header') };
    h.check('the list opened from the subcategory screen: back link and title on screen, below the top bar', onScreen(landing.back) && onScreen(landing.title) && landing.back.top >= landing.header.bottom, landing);
    c = await chips();
    h.check('product list of a subcategory: chips for "all" and every subcategory, the open one marked', c.shown && JSON.stringify(c.labels) === JSON.stringify(['הכל', 'תת א', 'תת ב']) && JSON.stringify(c.on) === '["תת א"]' && c.cards.length === 2, c);
    await page.evaluate(() => Array.from(document.querySelectorAll('#subcategory-chips .chip')).find((x) => x.textContent.trim() === 'תת ב').click());
    await settle(300);
    c = await chips();
    s = await state();
    h.check('tapping another chip shows that subcategory', JSON.stringify(c.on) === '["תת ב"]' && JSON.stringify(c.cards) === '["מוצר ב1"]' && s.sub === 'fx-sub2', { c, s });
    await page.evaluate(() => Array.from(document.querySelectorAll('#subcategory-chips .chip')).find((x) => x.textContent.trim() === 'הכל').click());
    await settle(300);
    c = await chips();
    s = await state();
    h.check('the "all" chip shows the whole category', JSON.stringify(c.on) === '["הכל"]' && c.cards.length === 3 && s.sub === null && c.title === 'קטגוריית בדיקה', { c, s });
    { const wide = await pageWider(); h.check('chips do not make the page wider than the screen', !wide, wide); }
    await page.goBack();
    await settle(500);
    s = await state();
    h.check('Back from the list returns to the subcategory screen (chips are not history steps)', s.view === 'subcategories' && s.category === 'fx-cat', s);
    await page.evaluate((id) => handleCategoryClick(id), plainCategory);
    await settle(300);
    c = await chips();
    h.check('a category without subcategories: no chips', !c.shown, c);
    // a long row of chips keeps its place when the catalogue is refreshed in the background
    const row = await page.evaluate(async () => {
        categories.push({ id: 'fx-cat2', name: 'קטגוריה עם הרבה תתי-קטגוריות', order: 1000 });
        for (let i = 1; i <= 9; i++) subcategories.push({ id: 'fx-many' + i, categoryId: 'fx-cat2', name: 'תת-קטגוריה ארוכה מספר ' + i, order: i });
        products.push({ id: 'fx-m1', name: 'מוצר ראשון', sku: 'FXM1', price: 50, categoryId: 'fx-cat2', subcategoryId: 'fx-many1' });
        showProducts('fx-cat2', null);
        await new Promise((r) => setTimeout(r, 200));
        const wrap = document.getElementById('subcategory-chips');
        const scrolls = wrap.scrollWidth > wrap.clientWidth + 20;
        wrap.scrollLeft = -260; // a Hebrew row scrolls towards negative numbers
        await new Promise((r) => setTimeout(r, 100));
        const before = Math.round(wrap.scrollLeft);
        const firstChip = wrap.querySelector('.chip');
        applyProductsData('onSnapshot'); // what a background update of the catalogue runs
        await new Promise((r) => setTimeout(r, 200));
        return { scrolls, before, after: Math.round(document.getElementById('subcategory-chips').scrollLeft), sameChips: document.querySelector('#subcategory-chips .chip') === firstChip };
    });
    h.check('background update: the row of chips stays where the visitor scrolled it', row.scrolls && row.before !== 0 && row.after === row.before && row.sameChips, row);
    const rowStyle = await page.evaluate(() => getComputedStyle(document.getElementById('subcategory-chips')).overflowX);
    h.check('the row of chips scrolls sideways under a finger', rowStyle === 'auto' || rowStyle === 'scroll', rowStyle);
    const ringRoom = await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('subcategory-chips')); return Math.min(parseFloat(cs.paddingTop), parseFloat(cs.paddingBottom)); });
    h.check('chips row leaves room for the keyboard focus ring (5px and up)', ringRoom >= 5, ringRoom);
    // the menu keeps its marked row when it is drawn again
    const marked = await page.evaluate((id) => { handleCategoryClick(id); redrawNavigation(); return Array.from(document.querySelectorAll('#mobile-nav .nav-link.active')).map((l) => l.dataset.category); }, plainCategory);
    h.check('menu drawn again inside a category: the category stays marked', marked.length === 1 && marked[0] === plainCategory, marked);
    await page.evaluate(() => { showCategoriesView(); pushHistoryState('categories'); });

    // ---------- menu and the phone's Back button, and one Escape = one layer ----------
    await page.evaluate((id) => handleCategoryClick(id), plainCategory);
    await settle(300);
    await page.click('.mobile-menu-btn');
    await settle();
    await page.goBack();
    await settle(400);
    let layers = await page.evaluate(() => ({ menu: document.getElementById('mobile-nav').classList.contains('active'), view: currentView, expanded: document.querySelector('.mobile-menu-btn').getAttribute('aria-expanded') }));
    h.check('Back with the menu open closes the menu', !layers.menu && layers.expanded === 'false', layers);
    await page.click('.mobile-menu-btn');
    await settle();
    await page.evaluate(() => document.getElementById('accessibility-btn').click());
    await settle(400);
    layers = await page.evaluate(() => ({ menu: document.getElementById('mobile-nav').classList.contains('active'), panel: document.getElementById('accessibility-panel').classList.contains('active') }));
    h.check('opening the accessibility panel takes the cursor out of the menu, so the menu closes (one layer at a time)', !layers.menu && layers.panel, layers);
    await page.keyboard.press('Escape');
    await settle(400);
    await page.evaluate(() => openProductModal(products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן')));
    await landed('.product-modal');
    await page.evaluate(() => document.getElementById('accessibility-btn').click());
    await settle(400);
    await page.keyboard.press('Escape');
    await settle(400);
    layers = await page.evaluate(() => ({ window: document.getElementById('product-modal').classList.contains('active'), panel: document.getElementById('accessibility-panel').classList.contains('active') }));
    h.check('Escape with the accessibility panel over a product window closes only the panel', layers.window && !layers.panel, layers);
    await page.keyboard.press('Escape');
    await settle(300);
    layers = await page.evaluate(() => ({ window: document.getElementById('product-modal').classList.contains('active') }));
    h.check('a second Escape closes the product window', !layers.window, layers);

    // ---------- home page before any category exists: a plain count, not "out of ... in the catalogue" ----------
    const noCategories = await page.evaluate(() => {
        const saved = categories;
        categories = [];
        showCategoriesView();
        const count = Array.from(document.querySelector('.products-count').childNodes).filter((n) => n.nodeType === 3 || getComputedStyle(n).display !== 'none').map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
        const out = { title: document.getElementById('current-category').textContent.trim(), count };
        categories = saved;
        showCategoriesView();
        return out;
    });
    h.check('home page with no categories lists everything under "all products" with a plain count', noCategories.title === 'כל המוצרים' && /^\d+( מתוך \d+)? מוצרים$/.test(noCategories.count), noCategories);
    h.check('with categories back, the home page shows the sample again', (await countText()).includes('בקטלוג') && (await page.evaluate(() => document.getElementById('current-category').textContent.trim())) === 'מוצרים נבחרים');
    // the real thing: jump to the main content the way the skip link does, and see where it lands
    const skipTarget = await page.evaluate(async () => {
        window.scrollTo({ top: 400, behavior: 'instant' });
        document.getElementById('main-content').scrollIntoView({ behavior: 'instant', block: 'start' });
        await new Promise((r) => setTimeout(r, 150));
        return { mainTop: Math.round(document.getElementById('main-content').getBoundingClientRect().top), barBottom: Math.round(document.querySelector('.header').getBoundingClientRect().bottom) };
    });
    h.check('"skip to the content" lands below the top bar', skipTarget.mainTop >= skipTarget.barBottom, skipTarget);
    await page.evaluate(() => { showCategoriesView(); pushHistoryState('categories'); });

    const leadTop = await page.evaluate(() => {
        openLeadModal(false);
        const box = document.querySelector('.lead-modal');
        box.style.maxHeight = '220px'; // a low screen: the form scrolls inside its window
        box.scrollTop = 120;
        const scrolled = box.scrollTop;
        closeLeadModal();
        openLeadModal(false);
        const after = box.scrollTop;
        closeLeadModal();
        box.style.maxHeight = '';
        return { scrolled, after };
    });
    h.check('the details form opens at its top even if it was left scrolled', leadTop.scrolled > 0 && leadTop.after === 0, leadTop);

    const banner = await page.evaluate(() => {
        const b = document.getElementById('site-banner');
        b.textContent = 'משלוח חינם בהזמנה מעל 2,000 ₪ עד סוף החודש';
        b.style.display = 'block';
        window.scrollTo({ top: 0, behavior: 'instant' });
        const r = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        const out = { top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), bar: Math.round(document.querySelector('.header').getBoundingClientRect().bottom), bg: cs.backgroundColor, color: cs.color };
        b.style.display = 'none';
        return out;
    });
    h.check('announcement banner: below the top bar, inside the screen, white on the readable orange', banner.top >= banner.bar && banner.left >= 0 && banner.right <= vp.w && banner.bg === 'rgb(196, 67, 0)' && banner.color === 'rgb(255, 255, 255)', banner);

    // ---------- welcome window names the new place of the list ----------
    const welcome = await page.evaluate(() => document.querySelector('#welcome-popup .welcome-steps').textContent.replace(/\s+/g, ' '));
    h.check('welcome window points to "my list", not to a black button that no longer exists', welcome.includes('הרשימה שלי') && !welcome.includes('הכפתור השחור'), welcome);

    h.check('no page errors on the catalogue', h.pageErrors(page).length === 0, h.pageErrors(page));
    await page.close();

    // ---------- high-contrast mode keeps the bars and the windows in place ----------
    page = await newPage();
    await h.openSite(page, { storage: { glasseria_accessibility: JSON.stringify({ fontSize: 0, highContrast: true, readableFont: false, stopAnimations: false, highlightLinks: false, bigCursor: false }) } });
    await page.evaluate(() => window.scrollTo(0, 1500));
    await settle(600);
    const contrastOn = await page.evaluate(() => /contrast/.test(getComputedStyle(document.documentElement).filter));
    h.check('high contrast: the mode is on', contrastOn);
    const greys = await page.evaluate(() => ({ tile: getComputedStyle(document.querySelector('.product-image')).backgroundColor, field: getComputedStyle(document.getElementById('site-search-input')).backgroundColor, page: getComputedStyle(document.body).backgroundColor }));
    h.check('high contrast: tiles and the search field keep a grey that survives the contrast filter', greys.tile === 'rgb(201, 201, 206)' && greys.field === 'rgb(201, 201, 206)' && greys.page === 'rgb(255, 255, 255)', greys);
    h.check('high contrast: top bar and tab bar are still on screen after scrolling', onScreen(await box('.header')) && onScreen(await box('.tabbar')), { header: await box('.header'), tabbar: await box('.tabbar') });
    await page.evaluate(() => openProductModal(products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן')));
    await landed('.product-modal');
    h.check('high contrast: the product window opens on screen', onScreen(await box('#modal-close')) && onScreen(await box('#modal-content .modal-favorite-btn')), { close: await box('#modal-close'), add: await box('#modal-content .modal-favorite-btn') });
    await page.evaluate(() => closeProductModal());
    h.check('high contrast: no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
    await page.close();
    for (const name of ['terms.html', 'accessibility.html']) {
        page = await newPage();
        await page.goto(h.SITE + name, { waitUntil: 'load' });
        await page.waitForSelector('#accessibility-btn', { timeout: 15000 });
        const worst = await page.evaluate(() => {
            const lum = (rgb) => { const m = rgb.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
            const card = lum(getComputedStyle(document.querySelector('.content-card')).backgroundColor);
            return { on: /contrast/.test(getComputedStyle(document.documentElement).filter), rows: Array.from(document.querySelectorAll('.content-card a, .content-card .check, .content-card p')).map((el) => { const fg = lum(getComputedStyle(el).color); return { what: el.className || el.tagName, ratio: Math.round(((Math.max(fg, card) + 0.05) / (Math.min(fg, card) + 0.05)) * 100) / 100 }; }).sort((a, b) => a.ratio - b.ratio).slice(0, 1) };
        });
        h.check(name + ' in high contrast: links, ticks and text on the grey cards keep 4.5 and up', worst.on && worst.rows[0].ratio >= 4.5, worst);
        await page.close();
    }
    // the pages below are checked in their normal look: wipe the saved setting first
    page = await newPage();
    await page.goto(h.SITE + 'terms.html', { waitUntil: 'load' });
    await page.evaluate(() => { try { localStorage.removeItem('glasseria_accessibility'); } catch (e) {} });
    await page.close();

    // ---------- the three other pages share the bar, the button and readable footers ----------
    for (const name of ['about.html', 'terms.html', 'accessibility.html']) {
        page = await newPage();
        await page.goto(h.SITE + name, { waitUntil: 'load' });
        await page.waitForSelector('#accessibility-btn', { timeout: 15000 });
        await settle(300);
        h.check(name + ': checked in its normal look (no accessibility mode left on)', await page.evaluate(() => getComputedStyle(document.documentElement).filter === 'none' && !/accessibility-/.test(document.body.className)));
        const top = { header: await box('.header'), h1: await page.evaluate(() => Math.round(document.querySelector('h1').getBoundingClientRect().top)) };
        h.check(name + ': top bar is fixed and does not cover the heading', onScreen(top.header) && top.header.position === 'fixed' && top.h1 >= top.header.bottom, top);
        await page.evaluate(() => window.scrollTo(0, 600));
        await settle();
        h.check(name + ': top bar stays on screen after scrolling', onScreen(await box('.header')));
        const btn = await box('#accessibility-btn');
        h.check(name + ': accessibility button is on screen and can be tapped', onScreen(btn) && btn.width >= 44 && (await tappable('#accessibility-btn')), btn);
        { const wide = await pageWider(); h.check(name + ': not wider than the screen', !wide, wide); }
        if (name === 'about.html') {
            await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
            await page.click('.mobile-menu-btn');
            await settle();
            const aboutMenu = { box: await box('#mobile-nav'), links: await page.evaluate(() => Array.from(document.querySelectorAll('#mobile-nav .nav-link')).map((l) => l.getAttribute('href'))), expanded: await page.evaluate(() => document.querySelector('.mobile-menu-btn').getAttribute('aria-expanded')) };
            const aboutBar = await page.evaluate(() => { const m = document.querySelector('.header .mobile-menu-btn').getBoundingClientRect(); const l = document.querySelector('.header .logo').getBoundingClientRect(); return { menuRightOfLogo: m.left >= l.right, firstInBar: document.querySelector('.header a, .header button').className.split(' ')[0] }; });
            h.check('about.html: menu on the right, logo on the left, menu first for the keyboard', aboutBar.menuRightOfLogo && aboutBar.firstInBar === 'mobile-menu-btn', aboutBar);
            h.check('about.html: opening the menu puts the cursor on its first row', await page.evaluate(() => document.activeElement === document.querySelector('#mobile-nav .nav-link')));
            h.check('about.html: the menu opens on screen with its two links', onScreen(aboutMenu.box) && aboutMenu.links.length === 2 && leadsTo(aboutMenu.links[0], 'index.html') && leadsTo(aboutMenu.links[1], 'about.html') && aboutMenu.expanded === 'true', aboutMenu);
            await page.mouse.click(4, aboutMenu.box.top + 40);
            await settle();
            h.check('about.html: a tap outside closes the menu', !(await page.evaluate(() => document.getElementById('mobile-nav').classList.contains('active'))));
            const home = await box('.back-to-catalog');
            h.check('about.html: the round "back to the catalogue" button is on screen, away from the accessibility button', onScreen(home) && apart(home, await box('#accessibility-btn')) && leadsTo(await page.evaluate(() => document.querySelector('.back-to-catalog').getAttribute('href')), 'index.html'), home);
        } else {
            const backLink = await page.evaluate(() => { const a = document.querySelector('.header .back-link'); const r = a.getBoundingClientRect(); return { href: a.getAttribute('href'), text: a.textContent.trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; });
            const textBar = await page.evaluate(() => { const b = document.querySelector('.header .back-link').getBoundingClientRect(); const l = document.querySelector('.header .logo').getBoundingClientRect(); return { backRightOfLogo: b.left >= l.right, firstInBar: document.querySelector('.header a, .header button').className.split(' ')[0] }; });
            h.check(name + ': "back to the catalogue" on the right, logo on the left', textBar.backRightOfLogo && textBar.firstInBar === 'back-link', textBar);
            h.check(name + ': "back to the catalogue" link is in the top bar and big enough to tap', leadsTo(backLink.href, 'index.html') && backLink.text === 'חזרה לקטלוג' && backLink.top >= 0 && backLink.bottom <= vp.h && backLink.height >= 44, backLink);
        }
        const text = await page.evaluate(() => {
            const lum = (rgb) => { const m = rgb.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
            const bgOf = (el) => { for (let n = el; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; const a = c.match(/[\d.]+/g).map(Number); if (a.length < 4 || a[3] > 0.9) return c; } return 'rgb(255, 255, 255)'; };
            const worst = Array.from(document.querySelectorAll('h1, h2, h3, p, li, .footer a')).filter((el) => el.textContent.trim() && el.getBoundingClientRect().width > 0 && !getComputedStyle(el).backgroundImage.includes('gradient')).map((el) => { const fg = lum(getComputedStyle(el).color); const bg = lum(bgOf(el)); return { text: el.textContent.trim().slice(0, 30), ratio: Math.round(((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)) * 100) / 100 }; }).sort((a, b) => a.ratio - b.ratio)[0];
            return worst;
        });
        h.check(name + ': every text has enough contrast (4.5 and up)', text.ratio >= 4.5, text);
        h.check(name + ': no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
        await page.close();
    }
});
