// The admin panel in the new design, on a phone (390x844, touch) and on a computer (1280x800).
// Runs on the local stand-in for Firebase with made-up data: no network to the real project,
// nothing can be written to it.
//
// What is checked: the navigation (side bar on a computer; top bar, bottom bar and the "more"
// sheet on a phone), the number of new inquiries on the menu, the inquiry cards and their
// three status buttons, the product rows, sizes of tap targets and of field text on a phone,
// that nothing sticks out sideways on any screen, and that the bars never cover the end of a
// screen. What the panel WRITES is checked separately, in admin-writes.check.js.
const { chromium } = require('playwright-core');
const h = require('./_harness');

const SCREENS = [
    ['dashboard', 'דשבורד'], ['inquiries', 'פניות'], ['products', 'מוצרים'], ['categories', 'קטגוריות'],
    ['subcategories', 'תת-קטגוריות'], ['csv-import', 'ייבוא מקובץ'], ['image-matcher', 'שיוך תמונות'],
    ['settings', 'הגדרות'], ['logs', 'לוגים']
];
const MAIN = ['dashboard', 'inquiries', 'products'];
const MORE = ['categories', 'subcategories', 'csv-import', 'image-matcher', 'settings', 'logs'];
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;

async function openPanel(browser, options, mock) {
    const context = await browser.newContext(Object.assign({ locale: 'he-IL' }, options));
    await h.useAdminMock(context, mock);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    page.on('dialog', (d) => d.accept().catch(() => {}));
    await page.goto(h.SITE + 'admin/', { waitUntil: 'load' });
    if (!(mock && mock.signedOut)) {
        await page.waitForFunction(() => document.getElementById('admin-panel').style.display === 'block', null, { timeout: 15000 });
        await page.waitForFunction(() => document.querySelectorAll('#products-tbody tr').length > 0, null, { timeout: 15000 });
        await page.waitForTimeout(400);
    } else {
        await page.waitForTimeout(600);
    }
    return { context, page, errors };
}

// everything below runs inside the page
const inPage = {
    box(sel) {
        const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height), display: cs.display, visibility: cs.visibility, position: cs.position };
    }
};

async function viewport(browser, name, options) {
    const phone = name === 'phone';
    const vp = options.viewport;
    const check = (label, ok, detail) => h.check(name + ': ' + label, ok, detail);
    const { context, page, errors } = await openPanel(browser, options);
    const box = (sel) => page.evaluate(inPage.box, sel);
    const onScreen = (b) => !!b && b.display !== 'none' && b.visibility !== 'hidden' && b.width > 0 && b.height > 0 && b.top >= 0 && b.bottom <= vp.height && b.left >= 0 && b.right <= vp.width;
    const shown = (b) => !!b && b.display !== 'none' && b.visibility !== 'hidden' && b.width > 0 && b.height > 0;
    const go = (section) => page.evaluate((s) => document.querySelector('.admin-nav button[data-section="' + s + '"]').click(), section);
    const activeSections = () => page.evaluate(() => Array.from(document.querySelectorAll('.section')).filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.id));
    // every visible element is measured against the window (a wide table inside its own
    // scrolling box is fine; the page itself must never scroll sideways)
    const sticksOut = () => page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const scrollers = '.variant-prices-matrix, .csv-import-table-wrapper, .logs-list, .log-tech pre, .im-images-grid, #im-products-list, .admin-nav-more';
        const out = [];
        document.querySelectorAll('body *').forEach((el) => {
            if (el.closest(scrollers)) return;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'absolute' && cs.clip !== 'auto') return;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return;
            if (r.right > vw + 1 || r.left < -1) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).split(' ')[0]) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
        });
        return { wider: document.documentElement.scrollWidth > vw + 1, out: out.slice(0, 5) };
    });

    try {
        // ---------- before anything is opened ----------
        check('the panel runs on the local stand-in, not on the real Firebase', await page.evaluate(() => !!window.__fb && Array.isArray(window.__fb.writes)));
        const firstBadge = await page.waitForFunction(() => { const b = document.getElementById('inquiries-badge'); return !!b && !b.hidden && b.textContent.trim() !== ''; }, null, { timeout: 5000 }).then(() => page.evaluate(() => { const b = document.getElementById('inquiries-badge'); const btn = b.closest('.admin-nav button[data-section="inquiries"]'); return { text: b.textContent.trim(), hiddenFromReader: b.getAttribute('aria-hidden'), said: btn && btn.getAttribute('aria-label'), screen: (document.querySelector('.section.active') || {}).id }; }), () => null);
        check('right after login, with only the dashboard opened, the inquiries button already shows how many are new (3)', !!firstBadge && firstBadge.text === '3' && firstBadge.screen === 'section-dashboard', firstBadge);
        check('a screen reader hears the number once, with its meaning ("inquiries, 3 new")', !!firstBadge && firstBadge.hiddenFromReader === 'true' && firstBadge.said === 'פניות, 3 חדשות', firstBadge);

        // ---------- look ----------
        const look = await page.evaluate(() => ({
            page: getComputedStyle(document.body).backgroundColor,
            ink: getComputedStyle(document.body).color,
            font: getComputedStyle(document.body).fontFamily,
            oldHeader: !!document.querySelector('.admin-header')
        }));
        check('the page is light grey with near-black text, as on the site', look.page === 'rgb(245, 245, 247)' && look.ink === 'rgb(26, 26, 26)', look);
        check('the system font comes first, as on the site', /^-apple-system/.test(look.font), look.font);
        check('the old purple header is gone', look.oldHeader === false);

        // ---------- navigation: nine screens, one visible at a time ----------
        const nav = await page.evaluate(() => Array.from(document.querySelectorAll('.admin-nav button[data-section]')).map((b) => ({ section: b.dataset.section, text: b.textContent.replace(/\s+/g, ' ').trim() })));
        check('the menu holds the nine screens, each once', nav.length === 9 && SCREENS.every(([s]) => nav.filter((n) => n.section === s).length === 1), nav.map((n) => n.section));
        check('menu names carry no emoji', nav.every((n) => !EMOJI.test(n.text)), nav.map((n) => n.text));
        const opened = [];
        let scrolledFirst = 0;
        for (const [section, title] of SCREENS) {
            if (await page.evaluate(() => { window.scrollTo(0, 300); return window.scrollY > 0; })) scrolledFirst++;
            await go(section);
            await page.waitForTimeout(250);
            const state = await page.evaluate((s) => {
                const sec = document.getElementById('section-' + s);
                const head = sec.querySelector('.page-title');
                return { current: Array.from(document.querySelectorAll('.admin-nav [aria-current="page"]')).map((b) => b.dataset.section).join(), visible: Array.from(document.querySelectorAll('.section')).filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.id), title: head ? head.childNodes[0].textContent.trim() : null, tag: head ? head.tagName : null, scrollY: Math.round(window.scrollY) };
            }, section);
            opened.push({ section, ok: state.visible.length === 1 && state.visible[0] === 'section-' + section && state.title === title && state.tag === 'H1' && state.scrollY === 0 && state.current === section, state });
        }
        check('each of the nine screens opens alone, at its top, under the one main title of the page, and is the one marked for a screen reader', opened.every((o) => o.ok), opened.filter((o) => !o.ok));
        if (phone) check('the page really was scrolled before some of those screens were opened (' + scrolledFirst + ')', scrolledFirst >= 3, scrolledFirst);

        // ---------- nothing sticks out sideways, the end of a screen is never under a bar ----------
        const wide = [];
        const covered = [];
        for (const [section] of SCREENS) {
            await go(section);
            if (section === 'logs') await page.evaluate(() => loadLogs());
            await page.waitForTimeout(350);
            const s = await sticksOut();
            if (s.wider || s.out.length) wide.push({ section, s });
            await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
            await page.waitForTimeout(150);
            const end = await page.evaluate(() => {
                const sec = document.querySelector('.section.active');
                const kids = Array.from(sec.querySelectorAll('*')).filter((el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.position !== 'fixed' && r.height > 0 && !el.closest('.bulk-bar'); });
                const bottom = Math.max.apply(null, kids.map((el) => el.getBoundingClientRect().bottom));
                const bar = document.querySelector('.admin-nav');
                const barTop = getComputedStyle(bar).position === 'fixed' ? bar.getBoundingClientRect().top : window.innerHeight;
                return { bottom: Math.round(bottom), barTop: Math.round(barTop) };
            });
            if (end.bottom > end.barTop) covered.push({ section, end });
            await page.evaluate(() => window.scrollTo(0, 0));
        }
        check('no screen is wider than the window', wide.length === 0, wide);
        check('the end of every screen can be scrolled clear of the bars', covered.length === 0, covered);

        if (phone) {
            // ---------- phone: top bar, bottom bar, "more" ----------
            await go('dashboard');
            const bar = await box('.admin-nav');
            const brand = await box('.admin-brand');
            const logout = await box('#logout-btn');
            check('a top bar with the name stays on screen', onScreen(brand) && brand.position === 'fixed' && brand.top < 20, brand);
            check('"log out" is on the top bar and big enough for a finger', onScreen(logout) && logout.width >= 44 && logout.height >= 44 && logout.top < 30, logout);
            check('"log out" still says what it does to a screen reader', await page.evaluate(() => /התנתק/.test(document.getElementById('logout-btn').textContent + (document.getElementById('logout-btn').getAttribute('aria-label') || ''))));
            check('the menu is a bar fixed at the bottom of the screen', onScreen(bar) && bar.position === 'fixed' && bar.bottom > vp.height - 40 && bar.height >= 56, bar);
            const tabs = await page.evaluate(() => Array.from(document.querySelectorAll('.admin-nav > button, .admin-nav > a')).filter((el) => getComputedStyle(el).display !== 'none').map((el) => { const r = el.getBoundingClientRect(); return { text: el.querySelector('span').textContent.trim(), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) }; }));
            check('the bottom bar holds four tabs: dashboard, inquiries, products, more (from the right)', tabs.length === 4 && tabs.map((t) => t.text).join(',') === 'דשבורד,פניות,מוצרים,עוד' && tabs[0].left > tabs[1].left && tabs[1].left > tabs[2].left && tabs[2].left > tabs[3].left, tabs);
            check('each tab is big enough for a finger and inside the bar', tabs.length === 4 && tabs.every((t) => t.width >= 60 && t.height >= 48 && t.top >= bar.top && t.bottom <= bar.bottom), tabs);
            const hiddenSix = await page.evaluate((more) => more.map((s) => getComputedStyle(document.querySelector('.admin-nav button[data-section="' + s + '"]')).display === 'none' || getComputedStyle(document.getElementById('admin-nav-more')).display === 'none'), MORE);
            check('the other six screens are tucked away until "more" is tapped', hiddenSix.every(Boolean), hiddenSix);

            const moreBox = await box('#admin-more-btn');
            await page.touchscreen.tap(moreBox.left + moreBox.width / 2, moreBox.top + moreBox.height / 2);
            await page.waitForTimeout(250);
            const sheet = await page.evaluate((more) => {
                const r = (el) => { const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), height: Math.round(b.height) }; };
                const sheetEl = document.getElementById('admin-nav-more');
                return {
                    expanded: document.getElementById('admin-more-btn').getAttribute('aria-expanded'),
                    display: getComputedStyle(sheetEl).display,
                    sheet: r(sheetEl),
                    bar: r(document.querySelector('#admin-more-btn')),
                    rows: more.map((s) => { const b = document.querySelector('.admin-nav button[data-section="' + s + '"]'); const cs = getComputedStyle(b); const hit = document.elementFromPoint(b.getBoundingClientRect().left + 30, b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2); return Object.assign(r(b), { section: s, shown: cs.display !== 'none', onTop: !!hit && (hit === b || b.contains(hit)) }); }),
                    backdrop: getComputedStyle(document.getElementById('admin-more-backdrop')).display
                };
            }, MORE);
            check('a tap on "more" opens a sheet with the other six screens', sheet.expanded === 'true' && sheet.display !== 'none' && sheet.rows.length === 6 && sheet.rows.every((r) => r.shown && r.onTop), sheet);
            check('the sheet sits above the bottom bar, inside the screen', sheet.sheet.top >= 60 && sheet.sheet.bottom <= sheet.bar.top + 1 && sheet.sheet.left >= 0 && sheet.sheet.right <= vp.width, sheet.sheet);
            check('every row of the sheet is big enough for a finger', sheet.rows.every((r) => r.height >= 44), sheet.rows.map((r) => r.height));
            check('the page behind the sheet is dimmed', sheet.backdrop !== 'none', sheet.backdrop);

            // a row of the sheet opens its screen, closes the sheet and marks "more"
            await page.evaluate(() => window.scrollTo(0, 300));
            const settingsRow = sheet.rows.find((r) => r.section === 'settings');
            await page.touchscreen.tap(settingsRow.left + 40, settingsRow.top + settingsRow.height / 2);
            await page.waitForTimeout(300);
            const afterPick = await page.evaluate(() => ({
                visible: Array.from(document.querySelectorAll('.section')).filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.id),
                sheet: getComputedStyle(document.getElementById('admin-nav-more')).display,
                backdrop: getComputedStyle(document.getElementById('admin-more-backdrop')).display,
                expanded: document.getElementById('admin-more-btn').getAttribute('aria-expanded'),
                moreMarked: document.getElementById('admin-more-btn').classList.contains('active'), focus: document.activeElement && document.activeElement.id,
                mainMarked: Array.from(document.querySelectorAll('.admin-nav > button.active')).length,
                scrollY: Math.round(window.scrollY)
            }));
            check('a row of the sheet opens its screen and closes the sheet', afterPick.visible.join() === 'section-settings' && afterPick.sheet === 'none' && afterPick.backdrop === 'none' && afterPick.expanded === 'false', afterPick);
            check('"more" is the marked tab while one of its screens is open, and the keyboard stays on it', afterPick.moreMarked && afterPick.mainMarked === 0 && afterPick.focus === 'admin-more-btn', afterPick);
            const tabText = await page.evaluate(() => Array.from(document.querySelectorAll('.admin-nav > button > span:not(.nav-badge), .admin-more-btn > span')).map((s) => parseFloat(getComputedStyle(s).fontSize)));
            check('the names of the tabs are 12px and up', tabText.length === 4 && tabText.every((x) => x >= 12), tabText);
            check('the screen that opens from the sheet starts at its top', afterPick.scrollY === 0, afterPick.scrollY);
            const settingsLoaded = await page.waitForFunction(() => getComputedStyle(document.getElementById('settings-form')).display !== 'none' && document.getElementById('settings-hero-subtitle').value !== '', null, { timeout: 5000 }).then(() => true, () => false);
            check('the settings screen that opens from the sheet loads its values', settingsLoaded);

            // a tab of the bar takes the mark back from "more"
            const productsTab = tabs.find((t) => t.text === 'מוצרים');
            await page.touchscreen.tap(productsTab.left + productsTab.width / 2, productsTab.top + productsTab.height / 2);
            await page.waitForTimeout(250);
            const afterTab = await page.evaluate(() => ({ more: document.getElementById('admin-more-btn').classList.contains('active'), tab: (document.querySelector('.admin-nav > button.active') || {}).dataset, visible: Array.from(document.querySelectorAll('.section')).filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.id) }));
            check('a tab of the bar opens its screen and takes the mark back', afterTab.more === false && afterTab.tab && afterTab.tab.section === 'products' && afterTab.visible.join() === 'section-products', afterTab);

            // closing the sheet without choosing: a tap outside, the Escape key, "more" again
            const sheetShown = () => page.evaluate(() => getComputedStyle(document.getElementById('admin-nav-more')).display !== 'none');
            await page.touchscreen.tap(moreBox.left + moreBox.width / 2, moreBox.top + moreBox.height / 2);
            await page.waitForTimeout(200);
            const open1 = await sheetShown();
            await page.touchscreen.tap(vp.width / 2, 120);
            await page.waitForTimeout(250);
            const stillProducts = (await activeSections()).join() === 'section-products';
            check('a tap outside the sheet closes it and opens nothing', open1 && !(await sheetShown()) && stillProducts);
            await page.focus('#admin-more-btn');
            await page.keyboard.press('Enter');
            await page.waitForTimeout(200);
            const open2 = await sheetShown();
            await page.keyboard.press('Escape');
            await page.waitForTimeout(200);
            const afterEsc = await page.evaluate(() => ({ shown: getComputedStyle(document.getElementById('admin-nav-more')).display !== 'none', focus: document.activeElement && document.activeElement.id }));
            check('the keyboard opens "more" with Enter; Escape closes it and returns to "more"', open2 && !afterEsc.shown && afterEsc.focus === 'admin-more-btn', { open2, afterEsc });
            await page.keyboard.press(' ');
            await page.waitForTimeout(200);
            const open3 = await sheetShown();
            await page.keyboard.press(' ');
            await page.waitForTimeout(200);
            check('the space key opens and closes "more" too', open3 && !(await sheetShown()));
        } else {
            // ---------- computer: side bar on the right ----------
            await go('dashboard');
            const side = await box('.admin-side');
            const content = await box('.admin-content');
            check('the menu is a bar that stays on the right side of the screen', onScreen(side) && side.position === 'fixed' && side.right > vp.width - 30 && side.width >= 200 && side.width <= 280 && side.height > vp.height - 40, side);
            check('the screen itself starts left of the menu, not under it', content.right <= side.left, { content, side });
            const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.admin-nav button[data-section]')).map((b) => { const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { section: b.dataset.section, top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height), onTop: !!hit && (hit === b || b.contains(hit)) }; }));
            check('all nine screens are one click away, in a column, nothing folded', rows.length === 9 && rows.every((r, i) => r.onTop && r.height >= 40 && r.bottom <= vp.height && (i === 0 || r.top >= rows[i - 1].bottom)), rows);
            check('"more" is not shown on a computer', !shown(await box('#admin-more-btn')));
            const logout = await box('#logout-btn');
            check('"log out" sits at the bottom of the side bar, with its name', onScreen(logout) && logout.top > rows[8].bottom && logout.right <= side.right && await page.evaluate(() => { const s = document.querySelector('#logout-btn span'); return !!s && s.getBoundingClientRect().width > 20; }), logout);
            await go('settings');
            const marked = await page.evaluate(() => { const b = document.querySelector('.admin-nav button.active'); return { section: b && b.dataset.section, count: document.querySelectorAll('.admin-nav button.active').length, bg: b && getComputedStyle(b).backgroundColor, color: b && getComputedStyle(b).color }; });
            check('the open screen is the one marked row of the menu (dark, white text)', marked.count === 1 && marked.section === 'settings' && marked.bg === 'rgb(26, 26, 26)' && marked.color === 'rgb(255, 255, 255)', marked);
        }

        // ---------- dashboard: "site figures" opened ----------
        await go('dashboard');
        const fold = await page.evaluate(() => { const b = document.querySelector('#section-dashboard .fold-btn'); if (!b) return null; const r = b.getBoundingClientRect(); return { tag: b.tagName, inHeading: !!b.closest('h2'), expanded: b.getAttribute('aria-expanded'), controls: b.getAttribute('aria-controls'), height: Math.round(r.height), widthShare: Math.round(r.width / b.closest('.card').getBoundingClientRect().width * 100) }; });
        check('the "site figures" heading is a real button inside a heading: for the keyboard too, the whole row, and it says it is closed', !!fold && fold.tag === 'BUTTON' && fold.inHeading && fold.expanded === 'false' && fold.controls === 'biz-stats-body' && fold.height >= 44 && fold.widthShare >= 80, fold);
        await page.focus('#section-dashboard .fold-btn');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => getComputedStyle(document.getElementById('biz-stats-grid')).display !== 'none' && document.querySelectorAll('#biz-breakdown li').length > 0, null, { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(300);
        const figures = await page.evaluate(() => {
            const r = (el) => { const b = el.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), width: Math.round(b.width), height: Math.round(b.height) }; };
            const tiles = Array.from(document.querySelectorAll('#biz-stats-grid .stat-card'));
            const lists = Array.from(document.querySelectorAll('#biz-breakdown .rank-list'));
            return {
                expanded: (document.querySelector('#section-dashboard .fold-btn') || document.body).getAttribute('aria-expanded'),
                tiles: tiles.map((t) => Object.assign(r(t), { number: t.querySelector('.stat-number').textContent.trim(), label: t.querySelector('.stat-label').textContent.trim(), numberSize: parseFloat(getComputedStyle(t.querySelector('.stat-number')).fontSize), numberTop: Math.round(t.querySelector('.stat-number').getBoundingClientRect().top), labelTop: Math.round(t.querySelector('.stat-label').getBoundingClientRect().top), align: getComputedStyle(t.querySelector('.stat-number')).textAlign })),
                lists: lists.map((l) => {
                    const title = l.closest('.rank-block').querySelector('h3');
                    return Object.assign(r(l), {
                        title: title.textContent, caption: getComputedStyle(title, '::after').content, marker: getComputedStyle(l.querySelector('li')).listStyleType,
                        rows: Array.from(l.querySelectorAll('li')).map((li) => {
                            const name = li.querySelector('.rank-name'), count = li.querySelector('.rank-count'), bar = li.querySelector('.rank-bar'), fill = bar.querySelector('i');
                            return { name: name.textContent.trim(), nameTag: name.tagName, count: parseInt(count.textContent, 10), said: count.textContent.replace(/\s+/g, ' ').trim(), sep: getComputedStyle(li.querySelector('.rank-sep')).display, nameRight: Math.round(name.getBoundingClientRect().right), nameBottom: Math.round(name.getBoundingClientRect().bottom), countRight: Math.round(count.getBoundingClientRect().right), lineHeight: Math.round(li.getBoundingClientRect().height), track: Math.round(bar.getBoundingClientRect().width), barHeight: Math.round(bar.getBoundingClientRect().height), barTop: Math.round(bar.getBoundingClientRect().top), fill: Math.round(fill.getBoundingClientRect().width), fillRight: Math.round(fill.getBoundingClientRect().right), trackRight: Math.round(bar.getBoundingClientRect().right) };
                        })
                    });
                }),
                bullets: document.querySelectorAll('#biz-breakdown ul').length,
                coloursInCode: document.querySelectorAll('#biz-breakdown [style*="color"], #biz-breakdown [style*="margin"], #biz-breakdown [style*="padding"]').length
            };
        });
        check('the keyboard opens "site figures" and the heading says it is open', figures.expanded === 'true' && figures.tiles.length === 4, figures.expanded);
        check('the four figures are read from the data (5 visits, 1 returning, 4 inquiries, 20%)', figures.tiles.map((t) => t.number).join() === '5,1,4,20%' && figures.tiles.map((t) => t.label).join() === 'כניסות,מבקרים חוזרים,פניות,מפייסבוק/אינסטגרם', figures.tiles.map((t) => t.number + ' ' + t.label));
        const tileRows = Array.from(new Set(figures.tiles.map((t) => t.top))).length;
        check(phone ? 'on a phone the four figures are two even rows of two (no lone tile)' : 'on a computer the four figures stay one row', figures.tiles.length === 4 && tileRows === (phone ? 2 : 1) && new Set(figures.tiles.map((t) => t.width)).size === 1, figures.tiles);
        const prodList = figures.lists[0], catList = figures.lists[1];
        check('most viewed products and categories are two lists with their titles', figures.lists.length === 2 && figures.bullets === 0 && /מוצרים/.test(prodList.title) && /קטגוריות/.test(catList.title), figures.lists.map((l) => l.title));
        check('a row holds the name and the number of views, each in its own piece (a name that ends in a number cannot swallow the count)', figures.lists.length === 2 && prodList.rows.length === 2 && prodList.rows[0].name === 'ארון אמבטיה מאליבו לבן' && prodList.rows[0].nameTag === 'BDI' && prodList.rows[0].count === 2 && /^2 צפיות$/.test(prodList.rows[0].said) && prodList.rows[1].count === 1 && catList.rows.length === 1, prodList && prodList.rows);
        if (phone) {
            check('on a phone the figures are quiet tiles: a small label and a number under it', figures.tiles.every((t) => t.numberSize <= 24 && t.height <= 76 && t.labelTop < t.numberTop && t.align !== 'center'), figures.tiles.map((t) => [t.numberSize, t.height, t.labelTop, t.numberTop, t.align]));
            check('on a phone a list is clean rows, not bullets: the name on the right, the number on the left, a thin bar under them', figures.lists.every((l) => l.marker === 'none' && l.rows.every((r) => r.sep === 'none' && r.nameRight > r.countRight && r.barHeight >= 3 && r.barHeight <= 6 && r.track >= 250 && r.barTop >= r.nameBottom)), prodList && prodList.rows);
            check('the bar of the first row is full, a row with half the views gets half a bar, starting from the right', Math.abs(prodList.rows[0].fill - prodList.rows[0].track) <= 1 && Math.abs(prodList.rows[1].fill - prodList.rows[1].track / 2) <= 2 && prodList.rows[1].fillRight === prodList.rows[1].trackRight, prodList && prodList.rows);
            check('on a phone the two lists are one under the other, the title says what the numbers are', catList.top >= prodList.bottom && figures.lists.every((l) => /צפיות/.test(l.caption)), figures.lists.map((l) => [l.top, l.bottom, l.caption]));
        } else {
            check('on a computer the lists keep their look: bullets, "name - N views" in one line, no bars', figures.lists.every((l) => l.marker === 'disc' && l.rows.every((r) => r.sep !== 'none' && r.barHeight === 0 && r.lineHeight <= 30)) && catList.top >= prodList.bottom && figures.tiles.every((t) => t.numberSize === 32 && t.align === 'center'), [figures.lists.map((l) => l.marker), prodList && prodList.rows, figures.tiles.map((t) => [t.numberSize, t.align])]);
        }
        check('nothing in the lists is styled from inside the code (only the length of a bar)', figures.coloursInCode === 0, figures.coloursInCode);
        const figuresWide = await sticksOut();
        check('"site figures" opened is not wider than the window', !figuresWide.wider && figuresWide.out.length === 0, figuresWide);
        await page.keyboard.press(' ');
        await page.waitForTimeout(200);
        const closed = await page.evaluate(() => ({ expanded: (document.querySelector('#section-dashboard .fold-btn') || document.body).getAttribute('aria-expanded'), body: getComputedStyle(document.getElementById('biz-stats-body')).display }));
        check('the space key closes "site figures" again', closed.expanded === 'false' && closed.body === 'none', closed);

        // ---------- the number of new inquiries on the menu ----------
        await go('dashboard');
        const badge = () => page.evaluate(() => { const b = document.getElementById('inquiries-badge'); if (!b) return null; const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), shown: getComputedStyle(b).display !== 'none' && r.width > 0, inside: !!b.closest('.admin-nav button[data-section="inquiries"]'), label: b.getAttribute('aria-label') }; });
        const fresh = await page.evaluate(() => typeof inquiriesData !== 'undefined' ? inquiriesData.filter((i) => (i.status || 'new') === 'new').length : -1);
        const b0 = await badge();
        check('the number of new inquiries sits on the inquiries button (3)', !!b0 && b0.inside && b0.shown && b0.text === '3' && fresh === 3, { b0, fresh });

        // ---------- inquiries ----------
        await go('inquiries');
        await page.waitForFunction(() => document.querySelectorAll('#inquiries-list > *').length > 0, null, { timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(300);
        const cards = await page.evaluate(() => Array.from(document.querySelectorAll('#inquiries-list .inq-card')).map((c) => ({
            note: (c.querySelector('input[id^="inq-note-"]') || {}).id,
            status: Array.from(c.querySelectorAll('.inq-status button')).map((b) => b.textContent.trim() + ':' + b.getAttribute('aria-pressed')),
            heights: Array.from(c.querySelectorAll('.inq-status button, .inq-note .btn, .btn-delete, .inq-note input')).map((b) => Math.round(b.getBoundingClientRect().height)),
            text: c.textContent.replace(/\s+/g, ' ').trim(),
            edge: getComputedStyle(c).borderInlineStartColor,
            inlineStyles: c.querySelectorAll('[style]').length
        })));
        check('every inquiry is a card of its own (5)', cards.length === 5, cards.length);
        const byNote = (id) => cards.find((c) => c.note === 'inq-note-' + id);
        check('a card shows the status as three buttons with the current one pressed', cards.length === 5 && byNote('inq-new-wa').status.join() === 'חדש:true,טופל:false,נסגרה עסקה:false' && byNote('inq-handled').status.join() === 'חדש:false,טופל:true,נסגרה עסקה:false' && byNote('inq-closed').status.join() === 'חדש:false,טופל:false,נסגרה עסקה:true' && byNote('inq-old').status.join() === 'חדש:true,טופל:false,נסגרה עסקה:false', cards.map((c) => c.status));
        check('a card keeps what the old row showed: source, items, estimate, customer, phone, note', cards.length === 5 && /וואטסאפ/.test(byNote('inq-new-wa').text) && /2 פריטים/.test(byNote('inq-new-wa').text) && /פריט אחד/.test(byNote('inq-handled').text) && !/1 פריטים/.test(byNote('inq-handled').text) && /הערכה ₪/.test(byNote('inq-new-wa').text) && /טופס/.test(byNote('inq-new-form').text) && /לקוחה לדוגמה/.test(byNote('inq-new-form').text) && /0501234567/.test(byNote('inq-new-form').text), cards.map((c) => c.text.slice(0, 120)));
        check('the note of an inquiry is still in its field', await page.evaluate(() => (document.getElementById('inq-note-inq-handled') || {}).value === 'חזרתי אליו. מגיע ביום חמישי'));
        check('cards of different states have different coloured edges', cards.length === 5 && new Set([byNote('inq-new-wa').edge, byNote('inq-new-form').edge, byNote('inq-handled').edge, byNote('inq-closed').edge]).size === 4, cards.map((c) => c.edge));
        check('the buttons and the field of a card are big enough for a finger', cards.length === 5 && cards.every((c) => c.heights.length >= 6 && c.heights.every((x) => x >= 40)), cards.map((c) => c.heights));
        check('no colours are written inside the cards by the code', cards.every((c) => c.inlineStyles === 0), cards.map((c) => c.inlineStyles));
        check('no emoji in the inquiries screen', !EMOJI.test(await page.evaluate(() => document.getElementById('section-inquiries').textContent)));

        // a real tap on a status button writes that status once; the pressed one writes nothing
        const writes = () => page.evaluate(() => window.__fb.writes.map((w) => w.op + ' ' + w.collection + '/' + w.id + ' ' + JSON.stringify(w.data)));
        const tapStatus = async (id, label) => {
            const b = await page.evaluate(([i, l]) => { const card = document.getElementById('inq-note-' + i).closest('.inq-card'); const btn = Array.from(card.querySelectorAll('.inq-status button')).find((x) => x.textContent.trim() === l); btn.scrollIntoView({ block: 'center' }); const r = btn.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [id, label]);
            if (phone) await page.touchscreen.tap(b.x, b.y); else await page.mouse.click(b.x, b.y);
            await page.waitForTimeout(300);
        };
        const w0 = await writes();
        await tapStatus('inq-new-wa', 'חדש');
        const w1 = await writes();
        check('a tap on the status that is already chosen writes nothing', w1.length === w0.length, w1.slice(w0.length));
        await tapStatus('inq-new-wa', 'טופל');
        const w2 = await writes();
        check('a tap on "handled" writes exactly that status, once', w2.length === w0.length + 1 && w2[w2.length - 1] === 'update glasseria_inquiries/inq-new-wa {"status":"handled"}', w2.slice(w0.length));
        const afterStatus = await page.evaluate(() => { const card = document.getElementById('inq-note-inq-new-wa').closest('.inq-card'); return { pressed: Array.from(card.querySelectorAll('.inq-status button')).filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()), cls: card.className, badge: document.getElementById('inquiries-badge').textContent.trim() }; });
        check('the card and the number on the menu follow the new status (2 new left)', afterStatus.pressed.join() === 'טופל' && /inq-handled/.test(afterStatus.cls) && afterStatus.badge === '2', afterStatus);
        const pressedLook = await page.evaluate(() => { const card = document.getElementById('inq-note-inq-new-wa').closest('.inq-card'); const on = card.querySelector('.inq-status .is-on'); return { focusOnPressed: document.activeElement === on, shadow: getComputedStyle(on).boxShadow, off: getComputedStyle(card.querySelector('.inq-status button:not(.is-on)')).boxShadow }; });
        check('the status that was just chosen keeps the keyboard on it', pressedLook.focusOnPressed, pressedLook);
        check('the chosen status is ringed in near-black, so it cannot be missed', /rgb\(26, 26, 26\)/.test(pressedLook.shadow) && !/rgb\(26, 26, 26\)/.test(pressedLook.off), pressedLook);
        // the filter, the note, the delete button
        await page.selectOption('#inquiries-filter', 'new');
        await page.waitForTimeout(200);
        const filtered = await page.evaluate(() => ({ cards: document.querySelectorAll('#inquiries-list .inq-card').length, badge: document.getElementById('inquiries-badge').textContent.trim() }));
        check('the filter shows the new inquiries only; the number on the menu still counts all of them', filtered.cards === 2 && filtered.badge === '2', filtered);
        await page.selectOption('#inquiries-filter', 'all');
        await page.waitForTimeout(200);
        await page.fill('#inq-note-inq-new-form', 'הערת בדיקה');
        const saveBtn = await page.evaluate(() => { const btn = document.getElementById('inq-note-inq-new-form').parentElement.querySelector('button'); btn.scrollIntoView({ block: 'center' }); const r = btn.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: btn.textContent.trim() }; });
        if (phone) await page.touchscreen.tap(saveBtn.x, saveBtn.y); else await page.mouse.click(saveBtn.x, saveBtn.y);
        await page.waitForTimeout(300);
        const w3 = await writes();
        check('"save note" writes the note of that inquiry, once', saveBtn.text === 'שמור הערה' && w3.length === w2.length + 1 && w3[w3.length - 1] === 'update glasseria_inquiries/inq-new-form {"notes":"הערת בדיקה"}', w3.slice(w2.length));
        const del = await page.evaluate(() => { const btn = document.getElementById('inq-note-inq-closed').closest('.inq-card').querySelector('.btn-delete'); btn.scrollIntoView({ block: 'center' }); const r = btn.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: btn.getAttribute('aria-label') }; });
        if (phone) await page.touchscreen.tap(del.x, del.y); else await page.mouse.click(del.x, del.y);
        await page.waitForTimeout(300);
        const delState = await page.evaluate(() => ({ open: document.getElementById('delete-modal').classList.contains('active'), writes: window.__fb.writes.length, confirm: (() => { const r = document.getElementById('confirm-delete-btn').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; })() }));
        check('the delete button of a card asks first and deletes nothing by itself', del.label === 'מחק פנייה' && delState.open && delState.writes === w3.length && delState.confirm.bottom <= vp.height && delState.confirm.height >= 44, delState);
        await page.evaluate(() => closeDeleteModal());
        // no new inquiries left: the number goes away
        await tapStatus('inq-new-form', 'נסגרה עסקה');
        const oneLeft = await page.evaluate(() => document.querySelector('.admin-nav button[data-section="inquiries"]').getAttribute('aria-label'));
        check('one new inquiry is read in the singular', oneLeft === 'פניות, פנייה חדשה אחת', oneLeft);
        await tapStatus('inq-old', 'טופל');
        const noBadge = await badge();
        check('with no new inquiries the number is not shown, and the button is read by its plain name', !!noBadge && noBadge.shown === false && await page.evaluate(() => !document.querySelector('.admin-nav button[data-section="inquiries"]').hasAttribute('aria-label')), noBadge);

        // ---------- products ----------
        await go('products');
        await page.waitForTimeout(300);
        const products = await page.evaluate(() => ({
            total: (document.getElementById('products-total') || {}).textContent,
            rows: Array.from(document.querySelectorAll('#products-tbody tr')).map((tr) => {
                const r = (el) => { const b = el.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), width: Math.round(b.width), height: Math.round(b.height) }; };
                return { id: tr.dataset.id, hidden: tr.classList.contains('is-hidden'), states: Array.from(tr.querySelectorAll('.state')).map((s) => s.textContent.trim()), price: tr.children[5].textContent.replace(/\s+/g, ' ').trim(), buttons: Array.from(tr.querySelectorAll('.actions button')).map(r), name: r(tr.children[3]), image: r(tr.children[2]), row: r(tr), inlineColours: tr.querySelectorAll('[style*="color"], [style*="background"]').length };
            })
        }));
        const row = (id) => products.rows.find((r) => r.id === id);
        check('the screen says how many products there are (8)', /^8 מוצרים$/.test((products.total || '').trim()), products.total);
        check('states are small words on the row: hidden, out of stock, sale', products.rows.length === 8 && row('p-hidden').states.join() === 'מוסתר' && row('p-hidden').hidden && row('p-out').states.join() === 'אזל' && row('p-lotus').states.join() === 'מבצע' && row('p-malibu').states.length === 0, products.rows.map((r) => r.id + ':' + r.states.join('+')));
        const hiddenRow = await page.evaluate(() => { const tr = document.querySelector('#products-tbody tr[data-id="p-hidden"]'); const name = tr.children[3]; return { opacity: getComputedStyle(name).opacity, color: getComputedStyle(name).color, picture: getComputedStyle(tr.querySelector('.table-image')).opacity, tag: getComputedStyle(tr.querySelector('.state')).color }; });
        check('a hidden product is greyed by colour and not by fading: its name stays readable, only its picture is faded', hiddenRow.opacity === '1' && hiddenRow.color === 'rgb(110, 110, 115)' && parseFloat(hiddenRow.picture) < 1, hiddenRow);
        const rowNames = await page.evaluate(() => { const tr = document.querySelector('#products-tbody tr[data-id="p-lotus"]'); return { edit: tr.querySelector('.btn-edit').getAttribute('aria-label'), del: tr.querySelector('.btn-delete').getAttribute('aria-label'), tick: tr.querySelector('.product-checkbox').getAttribute('aria-label') }; });
        check('the pencil, the bin and the tick box of a product are read with its name', rowNames.edit === 'עריכת ארון אמבטיה לוטוס לבן' && rowNames.del === 'מחיקת ארון אמבטיה לוטוס לבן' && rowNames.tick === 'בחר את ארון אמבטיה לוטוס לבן', rowNames);
        const codeDir = await page.evaluate(() => { const td = document.querySelector('#products-tbody tr[data-id="p-corner"]').children[4]; return getComputedStyle(td).direction + ':' + getComputedStyle(td).textAlign; });
        check('a product code reads left to right and still sits on the right of its column', codeDir === 'ltr:right', codeDir);
        check('a sale row shows the old price and the sale price; a product without a price says "quote"', /₪850\s*₪720/.test(row('p-lotus').price) && /הצעת מחיר/.test(row('p-front').price), [row('p-lotus').price, row('p-front').price]);
        check('no colours are written inside the product rows by the code', products.rows.every((r) => r.inlineColours === 0), products.rows.map((r) => r.inlineColours));
        check('every product row has its two buttons (edit, delete), big enough' + (phone ? ' for a finger' : ''), products.rows.every((r) => r.buttons.length === 2 && r.buttons.every((b) => b.width >= (phone ? 44 : 40) && b.height >= (phone ? 44 : 40) && b.left >= 0 && b.right <= vp.width)), products.rows.map((r) => r.buttons));
        const cells = await page.evaluate(() => {
            const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
            const tr = document.querySelector('#products-tbody tr[data-id="p-malibu"]');
            return {
                hint: vis(document.getElementById('products-drag-hint')),
                tick: vis(tr.querySelector('.product-checkbox')), drag: vis(tr.querySelector('.drag-handle')),
                loneDash: Array.from(tr.children).filter((td) => vis(td) && td.textContent.trim() === '-').length,
                rowBottom: Math.round(tr.getBoundingClientRect().bottom), actionsBottom: Math.round(tr.querySelector('td.actions').getBoundingClientRect().bottom),
                rowTop: Math.round(tr.getBoundingClientRect().top), actionsTop: Math.round(tr.querySelector('td.actions').getBoundingClientRect().top)
            };
        });
        if (phone) {
            check('on a phone, where rows are not dragged, the hint about dragging is not shown', cells.hint === false && cells.tick === false && cells.drag === false, cells);
            check('on a phone a product without a subcategory shows no lone dash', cells.loneDash === 0, cells);
        } else {
            check('on a computer products are ticked and dragged, and the hint says so', cells.hint && cells.tick && cells.drag, cells);
            check('the buttons of a product sit in a cell as tall as its row (the line under the row is straight)', cells.actionsTop === cells.rowTop && cells.actionsBottom === cells.rowBottom, cells);
        }
        if (phone) {
            check('on a phone a product is a row: picture on the right, name beside it, buttons on the left', products.rows.every((r) => r.image.left > r.name.left && r.buttons.every((b) => b.right <= r.name.left + 1) && r.name.width >= 150), products.rows.slice(0, 2));
            check('the long product name wraps inside its row', row('p-front').name.right <= vp.width && row('p-front').name.left >= 0 && row('p-front').name.height > row('p-corner').name.height, row('p-front').name);
        }
        await page.fill('#product-search', 'מאליבו');
        await page.waitForTimeout(250);
        const searched = await page.evaluate(() => ({ total: document.getElementById('products-total').textContent.trim(), rows: document.querySelectorAll('#products-tbody tr').length, hint: document.getElementById('products-drag-hint').textContent.trim() }));
        check('a search narrows the list and the count says so (1 of 8)', searched.rows === 1 && searched.total === '1 מתוך 8' && !EMOJI.test(searched.hint), searched);
        await page.fill('#product-search', '');
        await page.waitForTimeout(250);

        // the product window
        await page.evaluate(() => editProduct('p-lotus'));
        await page.waitForTimeout(400);
        const modal = await page.evaluate(() => {
            const r = (el) => { const b = el.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), width: Math.round(b.width), height: Math.round(b.height) }; };
            const m = document.querySelector('#product-modal .modal');
            const scroller = m.scrollHeight > m.clientHeight ? m : m.querySelector('.modal-body');
            scroller.scrollTop = 600;
            return { modal: r(m), close: r(document.getElementById('product-modal-close-x')), save: r(document.getElementById('save-product-btn')), closeLabel: document.getElementById('product-modal-close-x').getAttribute('aria-label'), name: document.getElementById('product-name').value, sale: document.getElementById('product-sale-price').value, scrolled: scroller.scrollTop };
        });
        check('the product window opens filled in (name, sale price)', modal.name === 'ארון אמבטיה לוטוס לבן' && modal.sale === '720', modal);
        check('while the window is scrolled its title, the close button and "save" stay on screen', modal.scrolled > 300 && modal.close.top >= 0 && modal.close.bottom <= vp.height && modal.save.top >= 0 && modal.save.bottom <= vp.height && modal.close.width >= (phone ? 44 : 40) && modal.save.height >= 44 && modal.closeLabel === 'סגירה', modal);
        if (phone) check('on a phone the window takes the whole screen', modal.modal.left === 0 && modal.modal.right === vp.width && modal.modal.top === 0 && modal.modal.bottom >= vp.height - 1, modal.modal);
        const modalWide = await sticksOut();
        check('the product window is not wider than the screen', !modalWide.wider && modalWide.out.length === 0, modalWide);
        const smallFieldsModal = await page.evaluate(() => Array.from(document.querySelectorAll('#product-modal input:not([type="checkbox"]):not([type="file"]), #product-modal select, #product-modal textarea')).filter((el) => el.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(el).fontSize) < 16).map((el) => el.id || el.name || el.className));
        if (phone) check('fields of the product window have text of 16px and up (an iPhone does not zoom the page)', smallFieldsModal.length === 0, smallFieldsModal);
        await page.evaluate(() => closeProductModal());

        // ---------- the windows with a keyboard only ----------
        if (!phone) {
            await go('products');
            await page.waitForTimeout(200);
            await page.focus('#products-tbody tr[data-id="p-lotus"] .btn-edit');
            await page.keyboard.press('Enter');
            await page.waitForTimeout(400);
            const dlg = await page.evaluate(() => { const m = document.querySelector('#product-modal .modal'); const title = document.getElementById(m.getAttribute('aria-labelledby') || '-'); return { open: document.getElementById('product-modal').classList.contains('active'), role: m.getAttribute('role'), modal: m.getAttribute('aria-modal'), title: title ? title.textContent.trim() : null, focusInside: m.contains(document.activeElement) || document.activeElement === m, others: Array.from(document.querySelectorAll('.modal')).map((x) => [x.getAttribute('role'), x.getAttribute('aria-modal'), !!document.getElementById(x.getAttribute('aria-labelledby') || '-')].join()) }; });
            check('a window says it is a window, with its title, and the keyboard moves into it when it opens', dlg.open && dlg.role === 'dialog' && dlg.modal === 'true' && dlg.title === 'עריכת מוצר' && dlg.focusInside && dlg.others.every((x) => x === 'dialog,true,true'), dlg);
            let escaped = 0;
            for (let i = 0; i < 70; i++) { await page.keyboard.press('Tab'); if (!(await page.evaluate(() => document.querySelector('#product-modal .modal').contains(document.activeElement)))) escaped++; }
            const lastStop = await page.evaluate(() => document.activeElement.id || document.activeElement.className || document.activeElement.tagName);
            for (let i = 0; i < 5; i++) { await page.keyboard.press('Shift+Tab'); if (!(await page.evaluate(() => document.querySelector('#product-modal .modal').contains(document.activeElement)))) escaped++; }
            check('Tab and Shift+Tab stay inside the open window (75 presses)', escaped === 0, { escaped, lastStop });
            await page.keyboard.press('Escape');
            await page.waitForTimeout(300);
            const afterEscape = await page.evaluate(() => ({ open: document.getElementById('product-modal').classList.contains('active'), back: document.activeElement === document.querySelector('#products-tbody tr[data-id="p-lotus"] .btn-edit') }));
            check('Escape closes the window and the keyboard returns to the button that opened it', afterEscape.open === false && afterEscape.back, afterEscape);
            await page.evaluate(() => deleteProduct('p-life'));
            await page.waitForTimeout(300);
            const delFocus = await page.evaluate(() => document.querySelector('#delete-modal .modal').contains(document.activeElement));
            await page.keyboard.press('Escape');
            await page.waitForTimeout(300);
            const delClosed = await page.evaluate(() => ({ open: document.getElementById('delete-modal').classList.contains('active'), writes: window.__fb.writes.filter((w) => w.op === 'delete' && w.id === 'p-life').length, still: !!document.querySelector('#products-tbody tr[data-id="p-life"]') }));
            check('the delete question takes the keyboard, and Escape answers "no": nothing is deleted', delFocus && delClosed.open === false && delClosed.writes === 0 && delClosed.still, { delFocus, delClosed });
        }

        // ---------- settings: the two home-page fields say what they do in the new site ----------
        await go('settings');
        await page.waitForFunction(() => getComputedStyle(document.getElementById('settings-form')).display !== 'none', null, { timeout: 5000 }).catch(() => {});
        const settings = await page.evaluate(() => {
            const group = (id) => document.getElementById(id).closest('.form-group').textContent.replace(/\s+/g, ' ').trim();
            return { title: group('settings-hero-title'), sub: group('settings-hero-subtitle'), titleFor: !!document.querySelector('label[for="settings-hero-title"]'), subPlaceholder: document.getElementById('settings-hero-subtitle').placeholder, titleValue: document.getElementById('settings-hero-title').value, save: !!document.getElementById('settings-save-btn') };
        });
        check('the headline field says it is optional and that the shop name alone is not shown', /לא חובה/.test(settings.title) && /שם העסק לבדו לא יוצג/.test(settings.title) && settings.titleFor, settings.title);
        check('the second field is named after what it is now: the sentence that opens the home page', /המשפט שפותח את דף הבית/.test(settings.sub) && settings.subPlaceholder === 'בוחרים מוצרים ושולחים לנו בוואטסאפ.', settings);
        check('the settings still load into the fields', settings.titleValue === 'Glasseria' && settings.save, settings);

        // ---------- every field of every screen and window has a name for a screen reader ----------
        const unnamed = await page.evaluate(() => {
            const out = [];
            document.querySelectorAll('#login-screen, .section, .modal').forEach((box) => {
                box.querySelectorAll('input:not([type="hidden"]):not([type="file"]), select, textarea').forEach((el) => {
                    const byFor = el.id && document.querySelector('label[for="' + el.id + '"]');
                    const wrapped = el.closest('label');
                    const named = (el.getAttribute('aria-label') || '').trim() || (byFor && byFor.textContent.trim()) || (wrapped && wrapped.textContent.trim());
                    if (!named) out.push((box.id || box.className.split(' ')[0]) + ' > ' + (el.id || el.name || el.className || el.type));
                });
            });
            return out;
        });
        check('every field (login, the nine screens, the four windows) has a name a screen reader can say', unnamed.length === 0, unnamed);
        const ltr = await page.evaluate(() => ['login-email', 'login-password', 'settings-contact-phone', 'product-sku', 'bulk-price-value'].map((id) => { const el = document.getElementById(id); return el ? id + ':' + el.getAttribute('dir') + ':' + getComputedStyle(el).textAlign : id + ':missing'; }));
        check('fields that hold a code, a phone number or a signed number run left to right, and still sit on the right', ltr.every((x) => /:ltr:right$/.test(x)), ltr);
        const hint = await page.evaluate(() => getComputedStyle(document.getElementById('product-search'), '::placeholder').color);
        check('the grey example text inside fields has a colour of its own, dark enough to read', hint === 'rgb(118, 118, 121)', hint);

        // ---------- every screen: sizes on a phone, no emoji in titles and buttons ----------
        const small = [];
        const tinyText = [];
        const emojiLeft = [];
        for (const [section] of SCREENS) {
            await go(section);
            if (section === 'logs') await page.evaluate(() => loadLogs());
            await page.waitForTimeout(300);
            const found = await page.evaluate(() => {
                const sec = document.querySelector('.section.active');
                const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
                const name = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ' ' + Math.round(el.getBoundingClientRect().height);
                return {
                    small: Array.from(sec.querySelectorAll('button, select, input:not([type="checkbox"]):not([type="file"]), textarea, a[href]')).filter((el) => vis(el) && el.getBoundingClientRect().height < 44).map(name),
                    tiny: Array.from(sec.querySelectorAll('select, input:not([type="checkbox"]):not([type="file"]), textarea')).filter((el) => vis(el) && parseFloat(getComputedStyle(el).fontSize) < 16).map(name),
                    emoji: Array.from(sec.querySelectorAll('h2, h3, button, label, .hint, .btn')).filter(vis).map((el) => el.textContent.replace(/\s+/g, ' ').trim()).filter((t) => /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u.test(t))
                };
            });
            if (found.small.length) small.push({ section, found: found.small });
            if (found.tiny.length) tinyText.push({ section, found: found.tiny });
            if (found.emoji.length) emojiLeft.push({ section, found: found.emoji });
        }
        check('titles, buttons and labels of every screen carry no emoji', emojiLeft.length === 0, emojiLeft);
        if (phone) {
            check('every button and field of every screen is 44px high and up', small.length === 0, small);
            check('every field of every screen has text of 16px and up', tinyText.length === 0, tinyText);
        }

        check('no page errors', errors.length === 0, errors);
    } catch (e) {
        check('the checks ran to their end', false, String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
    }
    await context.close();
}

(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        await viewport(browser, 'phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
        await viewport(browser, 'computer', { viewport: { width: 1280, height: 800 } });

        // more widths: nothing sticks out, the bars fit
        for (const [label, width, height, touch, shell] of [['narrow phone 320', 320, 640, true, 'bars'], ['narrowest table 769', 769, 1024, true, 'bars'], ['tablet 820', 820, 1180, true, 'bars'], ['small window 1000', 1000, 700, false, 'bars'], ['tablet on its side 1024', 1024, 768, true, 'bars'], ['narrowest side bar 1200', 1200, 760, false, 'side']]) {
            const { context, page, errors } = await openPanel(browser, touch ? { viewport: { width, height }, isMobile: true, hasTouch: true } : { viewport: { width, height } });
            const bad = [];
            for (const [section] of SCREENS) {
                await page.evaluate((s) => document.querySelector('.admin-nav button[data-section="' + s + '"]').click(), section);
                await page.waitForTimeout(300);
                const s = await page.evaluate(() => {
                    const vw = document.documentElement.clientWidth;
                    const scrollers = '.variant-prices-matrix, .csv-import-table-wrapper, .logs-list, .log-tech pre, .im-images-grid, #im-products-list, .admin-nav-more';
                    const out = [];
                    document.querySelectorAll('body *').forEach((el) => {
                        if (el.closest(scrollers)) return;
                        const cs = getComputedStyle(el);
                        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'absolute' && cs.clip !== 'auto') return;
                        const r = el.getBoundingClientRect();
                        if (r.width === 0 || r.height === 0) return;
                        if (r.right > vw + 1 || r.left < -1) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).split(' ')[0]) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
                    });
                    return { wider: document.documentElement.scrollWidth > vw + 1, out: out.slice(0, 4) };
                });
                if (s.wider || s.out.length) bad.push({ section, s });
            }
            h.check(label + ': no screen is wider than the window', bad.length === 0, bad);
            if (width >= 769) {
                await page.evaluate(() => document.querySelector('.admin-nav button[data-section="products"]').click());
                await page.waitForTimeout(250);
                const table = await page.evaluate(() => {
                    const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
                    const tr = document.querySelector('#products-tbody tr');
                    const head = document.querySelector('#products-table thead');
                    const b = tr.querySelector('td.actions .btn-delete').getBoundingClientRect();
                    const card = document.querySelector('.products-table-box'); const long = document.querySelector('#products-tbody tr[data-id="p-front"]').children[3].getBoundingClientRect(); const short = document.querySelector('#products-tbody tr[data-id="p-corner"]').children[3].getBoundingClientRect();
                    return { head: vis(head), tick: vis(tr.querySelector('.product-checkbox')), drag: vis(tr.querySelector('.drag-handle')), all: vis(document.getElementById('select-all-products')), hint: vis(document.getElementById('products-drag-hint')), deleteLeft: Math.round(b.left), deleteRight: Math.round(b.right), vw: document.documentElement.clientWidth, cardLeft: Math.round(card.getBoundingClientRect().left), cardScrolls: card.scrollWidth > card.clientWidth + 1, nameWidth: Math.round(long.width), longNameLines: Math.round(long.height / short.height * 10) / 10 };
                });
                h.check(label + ': products stay a full table that can be ticked and dragged, as before the redesign', table.head && table.tick && table.drag && table.all && table.hint, table);
                h.check(label + ': the whole table fits its card: nothing is cut and nothing scrolls sideways', table.deleteLeft >= table.cardLeft && table.deleteRight <= table.vw && table.cardScrolls === false, table);
                h.check(label + ': the name of a product gets room (170px and up; it was 110 before the column was widened)', table.nameWidth >= 170, table);
            }
            if (width >= 769) {
                // the bar of actions for ticked products: floats over the end of the screen
                await page.evaluate(() => { document.querySelectorAll('.product-checkbox')[0].click(); document.querySelectorAll('.product-checkbox')[1].click(); });
                await page.waitForTimeout(300);
                await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
                await page.waitForTimeout(300);
                const bulk = await page.evaluate(() => {
                    const r = (el) => { const b = el.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
                    const bar = document.getElementById('bulk-bar') || document.querySelector('.bulk-bar');
                    const nav = document.querySelector('.admin-nav');
                    const navFixed = getComputedStyle(nav).position === 'fixed';
                    const side = document.querySelector('.admin-side');
                    const sideFixed = getComputedStyle(side).position === 'fixed';
                    const lastRow = document.querySelector('#products-tbody tr:last-child');
                    const controls = Array.from(bar.querySelectorAll('button, select, input')).filter((el) => el.getBoundingClientRect().width > 0);
                    const covered = controls.filter((el) => { const b = el.getBoundingClientRect(); const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !(hit && (hit === el || el.contains(hit) || (hit.closest('label') && hit.closest('label').contains(el)))); }).map((el) => el.id || el.textContent.trim());
                    return { shown: getComputedStyle(bar).display !== 'none', bar: r(bar), navTop: navFixed ? Math.round(nav.getBoundingClientRect().top) : window.innerHeight, sideLeft: sideFixed ? Math.round(side.getBoundingClientRect().left) : window.innerWidth, lastRowBottom: Math.round(lastRow.getBoundingClientRect().bottom), controls: controls.length, covered, small: controls.filter((el) => el.type !== 'checkbox' && el.getBoundingClientRect().height < 40).map((el) => el.id || el.textContent.trim()), vw: window.innerWidth, vh: window.innerHeight };
                });
                h.check(label + ': the bar for ticked products is on screen, above the bottom tabs and beside the side bar', bulk.shown && bulk.bar.left >= 0 && bulk.bar.right <= bulk.sideLeft && bulk.bar.top >= 0 && bulk.bar.bottom <= bulk.navTop, bulk);
                h.check(label + ': with the page scrolled to its end the last product is above that bar', bulk.lastRowBottom <= bulk.bar.top, bulk);
                h.check(label + ': every control of that bar can be pressed and is 40px high and up', bulk.controls >= 7 && bulk.covered.length === 0 && bulk.small.length === 0, bulk);
                await page.evaluate(() => { clearBulkSelection(); window.scrollTo(0, 0); });
            }
            if (shell === 'side') {
                const side = await page.evaluate(() => { const r = (sel) => { const el = document.querySelector(sel); const b = el.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), position: getComputedStyle(el).position }; }; return { side: r('.admin-side'), content: r('.admin-content'), more: getComputedStyle(document.getElementById('admin-more-btn')).display }; });
                h.check(label + ': the side bar is on the right and the screen beside it', side.side.position === 'fixed' && side.side.right <= width && side.content.right <= side.side.left && side.more === 'none', side);
                h.check(label + ': no page errors', errors.length === 0, errors);
                await context.close();
                continue;
            }
            const bars = await page.evaluate(() => { const r = (sel) => { const el = document.querySelector(sel); const b = el.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), position: getComputedStyle(el).position }; }; return { nav: r('.admin-nav'), brand: r('.admin-brand'), logout: r('#logout-btn'), tabs: Array.from(document.querySelectorAll('.admin-nav > button, .admin-nav > a')).filter((el) => getComputedStyle(el).display !== 'none').map((el) => ({ text: el.querySelector('span').textContent.trim(), clipped: el.querySelector('span').scrollWidth > el.clientWidth + 1 })) }; });
            h.check(label + ': the top bar and the bottom bar fit the screen and no tab name is cut', bars.nav.position === 'fixed' && bars.nav.left >= 0 && bars.nav.right <= width && bars.brand.left >= 0 && bars.brand.right <= width && bars.logout.left >= 0 && bars.tabs.length === 4 && bars.tabs.every((t) => !t.clipped), bars);
            h.check(label + ': no page errors', errors.length === 0, errors);
            await context.close();
        }

        // the login screen
        for (const [label, options] of [['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }], ['computer', { viewport: { width: 1280, height: 800 } }]]) {
            const { context, page, errors } = await openPanel(browser, options, { signedOut: true });
            const login = await page.evaluate(() => {
                const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), width: Math.round(b.width), height: Math.round(b.height) }; };
                const boxEl = document.querySelector('.login-box');
                return {
                    shown: getComputedStyle(document.getElementById('login-screen')).display !== 'none', panel: getComputedStyle(document.getElementById('admin-panel')).display,
                    text: boxEl.textContent.replace(/\s+/g, ' ').trim(), brand: (boxEl.querySelector('.brand') || {}).textContent,
                    email: r(document.querySelector('.login-box input[type="email"]')), password: r(document.querySelector('.login-box input[type="password"]')),
                    submit: r(document.querySelector('.login-box button[type="submit"]')), forgot: r(document.getElementById('forgot-password-btn')),
                    fieldFont: parseFloat(getComputedStyle(document.querySelector('.login-box input[type="password"]')).fontSize),
                    submitBg: getComputedStyle(document.querySelector('.login-box button[type="submit"]')).backgroundColor,
                    navShown: Array.from(document.querySelectorAll('.admin-nav, .admin-brand, #logout-btn')).some((el) => { const b = el.getBoundingClientRect(); return getComputedStyle(el).display !== 'none' && b.width > 0 && b.height > 0; }),
                    vw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth
                };
            });
            h.check(label + ': signed out, only the login screen is shown (no menu, no bars)', login.shown && login.panel === 'none' && login.navShown === false, login);
            h.check(label + ': the login screen carries the name, no emoji, a dark button', login.brand === 'GLASSERIA' && !EMOJI.test(login.text) && login.submitBg === 'rgb(26, 26, 26)', login);
            h.check(label + ': the login fields and buttons are big enough and do not make an iPhone zoom', !!login.email && !!login.password && login.email.height >= 44 && login.password.height >= 44 && login.submit.height >= 44 && login.forgot.height >= 44 && login.fieldFont >= 16 && login.sw <= login.vw + 1, login);
            if (label === 'phone') {
                await page.fill('#login-email', 'owner@example.com');
                await page.fill('#login-password', 'wrong');
                await page.click('.login-box button[type="submit"]');
                await page.waitForTimeout(500);
                const wrong = await page.evaluate(() => { const e = document.getElementById('login-error'); const r = e.getBoundingClientRect(); return { shown: getComputedStyle(e).display !== 'none' && r.height > 0, text: e.textContent.trim(), role: e.getAttribute('role'), panel: getComputedStyle(document.getElementById('admin-panel')).display, inside: r.left >= 0 && r.right <= window.innerWidth }; });
                h.check('login: a wrong password is answered in Hebrew, on screen, and announced', wrong.shown && /[א-ת]/.test(wrong.text) && wrong.role === 'alert' && wrong.panel === 'none' && wrong.inside, wrong);
                // "forgot my password": a green note; a wrong password after it is an error again, not green
                await page.click('#forgot-password-btn');
                await page.waitForTimeout(400);
                const sent = await page.evaluate(() => { const e = document.getElementById('login-error'); const cs = getComputedStyle(e); return { text: e.textContent.trim(), color: cs.color, bg: cs.backgroundColor, mails: window.__fb.writes.filter((w) => w.op === 'password-reset').length }; });
                h.check('login: "forgot my password" asks for one reset mail and says so in a green note', sent.mails === 1 && /איפוס/.test(sent.text) && sent.color === 'rgb(20, 113, 63)' && sent.bg === 'rgb(232, 246, 238)', sent);
                await page.click('.login-box button[type="submit"]');
                await page.waitForTimeout(500);
                const again = await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('login-error')); return { color: cs.color, bg: cs.backgroundColor, text: document.getElementById('login-error').textContent.trim() }; });
                h.check('login: an error that follows the green note looks like an error again', again.color === 'rgb(168, 41, 31)' && again.bg === 'rgb(253, 236, 234)' && /שגוי/.test(again.text), again);
                await page.fill('#login-password', 'right-one');
                await page.click('.login-box button[type="submit"]');
                const entered = await page.waitForFunction(() => document.getElementById('admin-panel').style.display === 'block' && getComputedStyle(document.getElementById('login-screen')).display === 'none', null, { timeout: 8000 }).then(() => true, () => false);
                h.check('login: the right password opens the panel', entered);
                await page.waitForTimeout(400);
                const lb = await page.evaluate(() => { const r = document.getElementById('logout-btn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
                await page.touchscreen.tap(lb.x, lb.y);
                const out = await page.waitForFunction(() => getComputedStyle(document.getElementById('login-screen')).display !== 'none' && getComputedStyle(document.getElementById('admin-panel')).display === 'none', null, { timeout: 8000 }).then(() => true, () => false);
                h.check('login: a tap on "log out" returns to the login screen', out);
                const left = await page.evaluate(() => ({ email: document.getElementById('login-email').value, password: document.getElementById('login-password').value }));
                h.check('login: after "log out" the email and the password are no longer in the fields', left.email === '' && left.password === '', { email: left.email, passwordLength: left.password.length });
            }
            h.check(label + ': login screen, no page errors', errors.length === 0, errors);
            await context.close();
        }

        // An inquiry is written by anyone who visits the site, so whatever it holds must reach the
        // panel as text only. Three hostile inquiries are added to the made-up data: code inside
        // the id (two ways) and code inside the status.
        {
            const data = require('./_admin-data').build();
            const at = data.inquiries[0].createdAt;
            const item = [{ name: 'מוצר', sku: 'X', size: '', color: '', price: 10, quantity: 1 }];
            data.inquiries.push({ id: "x');window.__pwned=1;('", status: 'new', createdAt: at, items: item, itemCount: 1, totalValue: 10 });
            data.inquiries.push({ id: 'a"><img src=x onerror="window.__pwned=3">', status: 'new', createdAt: at, items: item, itemCount: 1, totalValue: 10 });
            data.inquiries.push({ id: 'inqBadStatus', status: 'new" onmouseover="window.__pwned=2" data-x="', createdAt: at, items: item, itemCount: 1, totalValue: 10 });
            const { context, page, errors } = await openPanel(browser, { viewport: { width: 1280, height: 800 } }, { data });
            await page.evaluate(() => document.querySelector('.admin-nav button[data-section="inquiries"]').click());
            await page.waitForFunction(() => document.querySelectorAll('#inquiries-list .inq-card').length > 0, null, { timeout: 8000 }).catch(() => {});
            await page.waitForTimeout(500);
            // press everything a hostile inquiry could have hooked: every button of every card, and pass the mouse over every card
            const pressed = await page.evaluate(async () => {
                const list = document.getElementById('inquiries-list');
                let n = 0;
                for (const card of Array.from(list.querySelectorAll('.inq-card'))) { card.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); }
                for (const sel of ['.btn-delete', '.inq-status button:not(.is-on)']) {
                    const ids = Array.from(list.querySelectorAll('input[id^="inq-note-"]')).map((i) => i.id);
                    for (const id of ids) { const input = document.getElementById(id); const b = input && input.closest('.inq-card').querySelector(sel); if (b) { b.click(); n++; await new Promise((r) => setTimeout(r, 60)); if (document.getElementById('delete-modal').classList.contains('active')) closeDeleteModal(); } }
                }
                return n;
            });
            await page.waitForTimeout(400);
            const hostile = await page.evaluate(() => {
                const list = document.getElementById('inquiries-list');
                return { pwned: window.__pwned, images: list.querySelectorAll('img').length, hooks: list.querySelectorAll('[onmouseover], [data-x], [onerror]').length, cards: list.querySelectorAll('.inq-card').length, classes: Array.from(list.querySelectorAll('.inq-card')).map((x) => x.className).filter((x) => /onmouseover|"/.test(x)), badStatusCard: (() => { const i = document.getElementById('inq-note-inqBadStatus'); return i ? i.closest('.inq-card').className : null; })(), summary: document.getElementById('inquiries-summary').textContent };
            });
            h.check('hostile inquiry: no code from an inquiry ever runs in the panel (' + pressed + ' buttons pressed)', pressed > 8 && hostile.pwned === undefined && hostile.images === 0 && hostile.hooks === 0, hostile);
            const total = parseInt((hostile.summary.match(/סה"כ פניות:\s*(\d+)/) || [])[1], 10);
            h.check('hostile inquiry: an inquiry whose id is not a plain database id is left out of the list and of the count; the real ones stay (6)', hostile.cards === 6 && total === 6, { cards: hostile.cards, total });
            h.check('hostile inquiry: a status the panel does not know is drawn as a plain card', hostile.classes.length === 0 && /^inq-card inq-new inq-wa$/.test(hostile.badStatusCard || ''), hostile.badStatusCard);
            h.check('hostile inquiry: no page errors', errors.length === 0, errors);
            await context.close();
        }

        // A note the owner typed and did not save yet stays in its field when the list is drawn
        // again (a status button was pressed, or the list was refreshed).
        {
            const { context, page, errors } = await openPanel(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
            await page.evaluate(() => document.querySelector('.admin-nav button[data-section="inquiries"]').click());
            await page.waitForFunction(() => document.querySelectorAll('#inquiries-list .inq-card').length === 5, null, { timeout: 8000 }).catch(() => {});
            await page.waitForTimeout(600);
            await page.fill('#inq-note-inq-new-form', 'טיוטה שלא נשמרה');
            await page.focus('#inq-note-inq-new-form');
            await page.evaluate(() => Array.from(document.getElementById('inq-note-inq-closed').closest('.inq-card').querySelectorAll('.inq-status button')).find((b) => b.textContent.trim() === 'טופל').click());
            await page.waitForTimeout(400);
            const afterStatusTap = await page.evaluate(() => ({ draft: document.getElementById('inq-note-inq-new-form').value, saved: document.getElementById('inq-note-inq-handled').value, focus: document.activeElement && document.activeElement.id, moved: document.getElementById('inq-note-inq-closed').closest('.inq-card').className }));
            h.check('unsaved note: it stays in its field, with the cursor, after a status button of another inquiry is pressed', afterStatusTap.draft === 'טיוטה שלא נשמרה' && afterStatusTap.saved === 'חזרתי אליו. מגיע ביום חמישי' && afterStatusTap.focus === 'inq-note-inq-new-form' && /inq-handled/.test(afterStatusTap.moved), afterStatusTap);
            await page.evaluate(() => loadInquiries());
            await page.waitForTimeout(600);
            const afterRefresh = await page.evaluate(() => ({ draft: document.getElementById('inq-note-inq-new-form').value, writes: window.__fb.writes.filter((w) => w.data && 'notes' in w.data).length }));
            h.check('unsaved note: it stays after the list is refreshed, and nothing was saved by itself', afterRefresh.draft === 'טיוטה שלא נשמרה' && afterRefresh.writes === 0, afterRefresh);
            h.check('unsaved note: no page errors', errors.length === 0, errors);
            await context.close();
        }

        // A low screen (a computer zoomed to 200%, a phone on its side): all six rows of "more" are in view.
        for (const [label, width, height] of [['zoomed computer 720x450', 720, 450], ['phone on its side 844x390', 844, 390]]) {
            const { context, page, errors } = await openPanel(browser, { viewport: { width, height } });
            await page.evaluate(() => document.getElementById('admin-more-btn').click());
            await page.waitForTimeout(300);
            const low = await page.evaluate(() => { const sheet = document.getElementById('admin-nav-more').getBoundingClientRect(); const rows = Array.from(document.querySelectorAll('#admin-nav-more button[data-section]')).map((b) => { const r = b.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height), text: b.textContent.trim() }; }); return { sheetTop: Math.round(sheet.top), sheetBottom: Math.round(sheet.bottom), rows, inView: rows.filter((r) => r.top >= sheet.top - 1 && r.bottom <= sheet.bottom + 1 && r.top >= 0).length }; });
            h.check(label + ': all six screens of "more" are in view without scrolling, each big enough for a finger', low.inView === 6 && low.rows.every((r) => r.height >= 44) && low.sheetTop >= 0, low);
            h.check(label + ': no page errors', errors.length === 0, errors);
            await context.close();
        }

        // More of the phone, at 390 and at 320: windows, very long texts, rows, logs.
        for (const [label, width, height] of [['phone', 390, 844], ['narrow phone 320', 320, 640]]) {
            const data = require('./_admin-data').build();
            data.inquiries.push({ id: 'inqLongText', status: 'new', source: 'form', createdAt: data.inquiries[0].createdAt, itemCount: 1, totalValue: 10,
                items: [{ name: 'מוצר' + 'ארוךמאוד'.repeat(14), sku: 'SKU-' + 'X'.repeat(60), size: '', color: '', price: 10, quantity: 1 }],
                customerName: 'שם' + 'ארוך'.repeat(30), customerPhone: '0500000000', customerNote: 'https://example.com/' + 'a'.repeat(120) });
            const { context, page, errors } = await openPanel(browser, { viewport: { width, height }, isMobile: true, hasTouch: true }, { data });
            const say = (name, ok, detail) => h.check(label + ' details: ' + name, ok, detail);
            const go = (section) => page.evaluate((s) => document.querySelector('.admin-nav button[data-section="' + s + '"]').click(), section);
            const outside = () => page.evaluate(() => {
                const vw = document.documentElement.clientWidth; const out = [];
                document.querySelectorAll('.section.active *, .modal-overlay.active *').forEach((el) => { if (el.closest('.variant-prices-matrix, .csv-import-table-wrapper, .log-tech pre')) return; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return; const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && (r.right > vw + 1 || r.left < -1)) out.push((el.id || el.className || el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); });
                return { wider: document.documentElement.scrollWidth > vw + 1, out: out.slice(0, 4) };
            });
            try {
                // inquiries: a link or a word with no spaces must fold inside its card
                await go('inquiries');
                await page.waitForFunction(() => document.querySelectorAll('#inquiries-list .inq-card').length === 6, null, { timeout: 8000 }).catch(() => {});
                await page.waitForTimeout(400);
                const longText = await outside();
                say('a very long link, name or product code in an inquiry folds inside its card', !longText.wider && longText.out.length === 0, longText);
                const inqButtons = await page.evaluate(() => { const card = document.getElementById('inq-note-inqLongText').closest('.inq-card'); const r = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; }; return { del: r(card.querySelector('.btn-delete')), status: Array.from(card.querySelectorAll('.inq-status button')).map(r), save: r(card.querySelector('.inq-note .btn')), refresh: r(document.querySelector('#section-inquiries .page-tools .btn')) }; });
                say('the delete button of an inquiry stays a round 44px button; status, save and refresh are 44px high', inqButtons.del[0] === inqButtons.del[1] && inqButtons.del[0] >= 44 && inqButtons.status.every((x) => x[1] >= 44) && inqButtons.save[1] >= 44 && inqButtons.refresh[1] >= 44, inqButtons);

                // products: rows
                await go('products');
                await page.waitForTimeout(300);
                const rows = await page.evaluate(() => Array.from(document.querySelectorAll('#products-tbody tr')).map((tr) => { const r = (el) => { const b = el.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), width: Math.round(b.width), shown: getComputedStyle(el).display !== 'none' }; }; return { id: tr.dataset.id, sku: r(tr.children[4]), price: r(tr.children[5]), actions: r(tr.querySelector('td.actions')), height: Math.round(tr.getBoundingClientRect().height) }; }));
                say('in every product row the price and the product code keep clear of the buttons, also with a long code', rows.length === 8 && rows.every((r) => r.price.width >= 40 && r.price.left >= r.actions.right - 1 && (!r.sku.shown || r.sku.left >= r.actions.right - 1)), rows.filter((r) => !(r.price.width >= 40 && r.price.left >= r.actions.right - 1 && (!r.sku.shown || r.sku.left >= r.actions.right - 1))));
                await page.fill('#product-search', 'אין-מוצר-כזה');
                await page.waitForTimeout(300);
                const empty = await page.evaluate(() => { const e = document.getElementById('products-empty'); return e ? { shown: getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0, text: e.textContent.trim(), rows: document.querySelectorAll('#products-tbody tr').length } : null; });
                say('a search that finds nothing says so, instead of an empty white card', !!empty && empty.shown && /לא נמצאו/.test(empty.text) && empty.rows === 0, empty);
                await page.fill('#product-search', '');
                await page.waitForTimeout(300);
                say('with the search cleared the note is gone', await page.evaluate(() => { const e = document.getElementById('products-empty'); return !!e && getComputedStyle(e).display === 'none' && document.querySelectorAll('#products-tbody tr').length === 8; }));

                // the product window: opens at its top every time; the page behind it stands still
                await page.evaluate(() => window.scrollTo(0, 200));
                const pageY = await page.evaluate(() => Math.round(window.scrollY));
                await page.evaluate(() => editProduct('p-malibu')); // two pictures: the drag of pictures is on
                await page.waitForTimeout(400);
                const drag = await page.evaluate(() => (typeof imagesSortable !== 'undefined' && imagesSortable ? [imagesSortable.option('delay'), imagesSortable.option('delayOnTouchOnly')] : null));
                await page.evaluate(() => closeProductModal());
                await page.waitForTimeout(200);
                await page.evaluate(() => editProduct('p-lotus'));
                await page.waitForTimeout(400);
                const open1 = await page.evaluate(() => { const m = document.querySelector('#product-modal .modal'); const first = m.querySelector('.variant-prices-matrix td:first-child'); const s = { lock: getComputedStyle(document.documentElement).overflowY, contain: getComputedStyle(m).overscrollBehaviorY, pad: parseFloat(getComputedStyle(m).scrollPaddingBottom) || 0, sticky: first ? getComputedStyle(first).position : 'no matrix', drag: typeof imagesSortable !== 'undefined' && imagesSortable ? [imagesSortable.option('delay'), imagesSortable.option('delayOnTouchOnly')] : null }; m.scrollTop = m.scrollHeight; return Object.assign(s, { scrolled: Math.round(m.scrollTop) }); });
                say('while a window is open the page behind it cannot scroll, and a swipe past the end of the window stops there', open1.lock === 'hidden' && open1.contain === 'contain', open1);
                say('a field reached with the keyboard is kept clear of the title and of the buttons of the window', open1.pad >= 80, open1.pad);
                say('in the table of prices the names of the sizes stay in place while the table is swiped sideways', open1.sticky === 'sticky', open1.sticky);
                say('a picture of a product is dragged only after a long press, so a finger on a picture scrolls the form', !!drag && drag[0] >= 200 && drag[1] === true, drag);
                await page.evaluate(() => closeProductModal());
                await page.waitForTimeout(200);
                const closed = await page.evaluate(() => ({ lock: getComputedStyle(document.documentElement).overflowY, y: Math.round(window.scrollY) }));
                say('when the window closes the page scrolls again and is where it was', closed.lock !== 'hidden' && closed.y === pageY, { closed, pageY });
                await page.evaluate(() => editProduct('p-corner'));
                await page.waitForTimeout(400);
                const open2 = await page.evaluate(() => { const m = document.querySelector('#product-modal .modal'); const r = document.getElementById('product-name').getBoundingClientRect(); return { scrolledBefore: null, top: Math.round(m.scrollTop), nameTop: Math.round(r.top), nameBottom: Math.round(r.bottom), vh: window.innerHeight }; });
                say('the product window opens at its top the second time too (it was left scrolled to its end: ' + open1.scrolled + ')', open1.scrolled > 200 && open2.top === 0 && open2.nameTop > 0 && open2.nameBottom < open2.vh, open2);
                await page.evaluate(() => closeProductModal());

                // short windows: the delete question is a small box, the category window keeps its buttons at the bottom
                await page.evaluate(() => deleteProduct('p-life'));
                await page.waitForTimeout(300);
                const del = await page.evaluate(() => { const m = document.querySelector('#delete-modal .modal'); const r = m.getBoundingClientRect(); const b = document.getElementById('confirm-delete-btn').getBoundingClientRect(); return { open: document.getElementById('delete-modal').classList.contains('active'), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), height: Math.round(r.height), vh: window.innerHeight, vw: window.innerWidth, gapUnderButtons: Math.round(r.bottom - b.bottom), buttonHeight: Math.round(b.height) }; });
                say('the delete question is a small box in the middle of the screen, not a blank white screen', del.open && del.height < del.vh * 0.6 && del.top > 40 && del.left >= 10 && del.right <= del.vw - 10 && del.gapUnderButtons <= 40 && del.buttonHeight >= 44, del);
                await page.evaluate(() => closeDeleteModal());
                await page.evaluate(() => openCategoryModal());
                await page.waitForTimeout(300);
                const cat = await page.evaluate(() => { const m = document.querySelector('#category-modal .modal'); const f = m.querySelector('.modal-footer').getBoundingClientRect(); return { footerBottom: Math.round(f.bottom), vh: window.innerHeight, modalBottom: Math.round(m.getBoundingClientRect().bottom) }; });
                say('in a short window the buttons sit at the bottom of the screen, not in its middle', Math.abs(cat.footerBottom - cat.vh) <= 2, cat);
                await page.evaluate(() => closeCategoryModal());

                // "more" also holds the page still
                await page.evaluate(() => document.getElementById('admin-more-btn').click());
                await page.waitForTimeout(200);
                say('while "more" is open the page behind it cannot scroll', await page.evaluate(() => getComputedStyle(document.documentElement).overflowY === 'hidden' && getComputedStyle(document.getElementById('admin-nav-more')).overscrollBehaviorY === 'contain'));
                await page.evaluate(() => document.getElementById('admin-more-btn').click());

                // logs: one scroll (the page), the filter works by itself, the name of the device is whole
                await go('logs');
                await page.waitForFunction(() => document.querySelectorAll('.log-session').length > 0, null, { timeout: 8000 }).catch(() => {});
                await page.waitForTimeout(300);
                const logs1 = await page.evaluate(() => { const list = document.getElementById('logs-container'); return { sessions: document.querySelectorAll('.log-session').length, overflow: getComputedStyle(list).overflowY, cut: Array.from(document.querySelectorAll('.log-session-device')).filter((d) => d.scrollWidth > d.clientWidth + 1).length, small: Array.from(document.querySelectorAll('#section-logs .page-tools .btn, #section-logs .page-tools select')).map((b) => Math.round(b.getBoundingClientRect().height)) }; });
                say('the list of visits is part of the page (one scroll, not a box inside a box), and no device name is cut', logs1.sessions >= 5 && logs1.overflow === 'visible' && logs1.cut === 0 && logs1.small.every((x) => x >= 44), logs1);
                await page.selectOption('#logs-filter', 'error');
                await page.waitForTimeout(700);
                const logs2 = await page.evaluate(() => document.querySelectorAll('.log-session').length);
                say('choosing "errors" in the filter shows the visits with errors at once, without pressing refresh', logs2 > 0 && logs2 < logs1.sessions, { before: logs1.sessions, after: logs2 });
                await page.evaluate(() => { const s = document.querySelector('.log-session-header'); if (s) s.click(); });
                await page.waitForTimeout(300);
                const tech = await page.evaluate(() => Array.from(document.querySelectorAll('.log-session.open .log-tech summary')).map((x) => Math.round(x.getBoundingClientRect().height)));
                say('"technical details" of a log line is big enough for a finger', tech.length === 0 || tech.every((x) => x >= 40), tech);
                say('no page errors', errors.length === 0, errors);
            } catch (e) {
                say('the checks ran to their end', false, String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
            }
            await context.close();
        }
    } finally {
        await browser.close();
    }
    h.finish();
})();
