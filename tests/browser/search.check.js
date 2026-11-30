// Search by product name or SKU (requested 30.11.2026).
const h = require('./_harness');

h.run(async (newPage) => {
    const page = await newPage();
    await h.openSite(page);

    const view = () => page.evaluate(() => ({
        title: currentCategoryTitle.textContent.trim(),
        count: document.getElementById('products-count').textContent.trim(),
        names: Array.from(document.querySelectorAll('#products-grid .product-card .product-name')).map((e) => e.textContent.trim()),
        gridShown: getComputedStyle(document.getElementById('products-grid')).display !== 'none',
        empty: getComputedStyle(document.getElementById('no-products')).display !== 'none' ? document.getElementById('no-products').textContent.trim() : '',
        categoriesShown: getComputedStyle(document.getElementById('categories')).display !== 'none',
        input: document.getElementById('site-search-input').value,
        clearShown: !document.getElementById('site-search-clear').hidden,
        view: currentView
    }));
    const type = async (text) => { await page.fill('#site-search-input', text); await page.waitForTimeout(450); };

    // ---------- the field itself ----------
    const field = await page.evaluate(() => {
        const input = document.getElementById('site-search-input');
        const r = input.getBoundingClientRect();
        return { type: input.type, placeholder: input.placeholder, fontSize: getComputedStyle(input).fontSize, visible: r.width > 150 && r.height >= 44 && r.top >= 0 && r.top < window.innerHeight,
            label: input.getAttribute('aria-label') || (document.querySelector('label[for="site-search-input"]') || { textContent: '' }).textContent.trim(), role: document.getElementById('site-search').getAttribute('role') };
    });
    h.check('search field is on the first screen, big enough, 16px text', field.visible && field.fontSize === '16px' && field.type === 'search', field);
    h.check('search field wording', field.placeholder === 'חיפוש לפי שם מוצר או מק"ט' && !!field.label && field.role === 'search', field);

    // ---------- by name ----------
    await type('מאליבו');
    let v = await view();
    h.check('by name: results page with a heading', v.title === 'תוצאות חיפוש: "מאליבו"' && v.view === 'products' && !v.categoriesShown, v);
    h.check('by name: every result has the word, and there is at least one', v.names.length > 0 && v.names.every((n) => n.includes('מאליבו')) && v.count === String(await page.evaluate(() => products.filter((p) => !p.hidden && (p.name || '').includes('מאליבו')).length)), v);
    h.check('clear button appears while there is text', v.clearShown, v);

    // ---------- by SKU ----------
    await type('pr407');
    v = await view();
    const expectSku = await page.evaluate(() => products.filter((p) => !p.hidden && /pr407/i.test(String(p.sku || '').replace(/[\s-]/g, ''))).map((p) => p.name).sort());
    h.check('by SKU (small letters): all products with that SKU', expectSku.length > 0 && Number(v.count) === expectSku.length && v.title === 'תוצאות חיפוש: "pr407"', { v, expectSku });
    await type('PR 407');
    const v2 = await view();
    h.check('by SKU typed with a space: same results', v2.count === v.count, v2);

    // ---------- a background catalogue update keeps the results ----------
    await page.evaluate(() => applyProductsData('onSnapshot'));
    v = await view();
    h.check('background update: still on the results', v.title === 'תוצאות חיפוש: "PR 407"' && v.count === v2.count && v.input === 'PR 407', v);

    // ---------- nothing found ----------
    await type('זזזזקקקק');
    v = await view();
    h.check('nothing found: clear message, no cards', v.count === '0' && !v.gridShown && v.empty === 'לא נמצאו מוצרים עבור "זזזזקקקק"', v);

    // ---------- the usual "empty category" wording is back afterwards ----------
    await page.click('#site-search-clear');
    await page.waitForTimeout(300);
    v = await view();
    h.check('clear button: back to the home page with an empty field', v.view === 'categories' && v.categoriesShown && v.input === '' && !v.clearShown, v);
    const emptyText = await page.evaluate(() => document.querySelector('#no-products p').textContent.trim());
    h.check('the regular empty-category wording is restored', emptyText === 'אין מוצרים בקטגוריה זו', emptyText);

    // ---------- one letter does not search ----------
    await type('מ');
    v = await view();
    h.check('a single letter does not start a search', v.view === 'categories' && v.categoriesShown && v.input === 'מ', v);

    // ---------- deleting back to one letter leaves the results without wiping what was typed ----------
    await type('מאל');
    await type('מ');
    v = await view();
    h.check('deleting down to one letter returns home and keeps the letter', v.view === 'categories' && v.input === 'מ', v);

    // ---------- Enter does not reload the page ----------
    await type('ארון');
    await page.press('#site-search-input', 'Enter');
    await page.waitForTimeout(300);
    v = await view();
    h.check('Enter keeps the results (no page reload)', v.title === 'תוצאות חיפוש: "ארון"' && v.names.length > 0, v);

    // ---------- leaving through the menu empties the field ----------
    const catId = await page.evaluate(() => categories.find((c) => products.some((p) => !p.hidden && p.categoryId === c.id)).id);
    await page.evaluate((id) => { document.getElementById('site-search-input').blur(); handleCategoryClick(id); }, catId);
    await page.waitForTimeout(300);
    v = await view();
    h.check('choosing a category leaves the search and empties the field', v.input === '' && !v.title.includes('תוצאות חיפוש'), v);

    // ---------- browser Back from the results ----------
    await page.evaluate(() => { showCategoriesView(); pushHistoryState('categories'); });
    await type('מאליבו');
    await page.evaluate(() => document.getElementById('site-search-input').blur());
    await page.goBack();
    await page.waitForTimeout(400);
    v = await view();
    h.check('Back from the results returns to the home page', v.view === 'categories' && v.categoriesShown && v.input === '', v);
    await page.goForward();
    await page.waitForTimeout(400);
    v = await view();
    h.check('Forward returns to the same results', v.title === 'תוצאות חיפוש: "מאליבו"' && v.input === 'מאליבו' && v.names.length > 0, v);

    // ---------- Back pressed right after the last letter must not jump back into the results ----------
    await page.evaluate(() => { document.getElementById('site-search-input').blur(); showCategoriesView(); pushHistoryState('categories'); });
    await type('מקל');
    await page.focus('#site-search-input');
    await page.keyboard.type('ח');           // a pending search is now waiting (250ms)
    await page.goBack();
    await page.waitForTimeout(700);
    v = await view();
    h.check('Back right after typing stays on the home page', v.view === 'categories' && v.categoriesShown, v);
    h.check('Back with the cursor still in the field empties the field', v.input === '' && !v.clearShown, v);

    // ---------- choosing a category right after typing must not be overridden by the pending search ----------
    await type('מקל');
    await page.focus('#site-search-input');
    await page.keyboard.type('ח');
    await page.evaluate((id) => handleCategoryClick(id), catId);
    await page.waitForTimeout(700);
    v = await view();
    h.check('a category chosen right after typing stays (no jump to the results)', !v.title.includes('תוצאות חיפוש'), v);

    // ---------- search + clear, several times, must not leave dead steps for the Back button ----------
    await page.evaluate((id) => { document.getElementById('site-search-input').blur(); showCategoriesView(); pushHistoryState('categories'); handleCategoryClick(id); }, catId);
    await page.waitForTimeout(300);
    const startedIn = (await view()).title;
    for (const word of ['מאליבו', 'ארון', 'כיור']) {
        await type(word);
        await page.click('#site-search-clear');
        await page.waitForTimeout(350);
    }
    v = await view();
    h.check('clearing the search returns to the screen the search started from', v.title === startedIn && v.input === '', { v, startedIn });
    await page.evaluate(() => document.getElementById('site-search-input').blur());
    await page.goBack();
    await page.waitForTimeout(400);
    v = await view();
    h.check('after three search-and-clear rounds ONE Back leaves that screen', v.title !== startedIn, { v, startedIn });

    // ---------- each search step in the history keeps its own text ----------
    await page.evaluate(() => { showCategoriesView(); pushHistoryState('categories'); });
    await type('מאליבו');
    await page.evaluate((id) => { document.getElementById('site-search-input').blur(); handleCategoryClick(id); }, catId);
    await page.waitForTimeout(300);
    await type('כיור');
    await page.evaluate(() => document.getElementById('site-search-input').blur());
    await page.goBack();
    await page.waitForTimeout(400);
    await page.goBack();
    await page.waitForTimeout(400);
    v = await view();
    h.check('two Backs from a second search return to the FIRST search and its text', v.title === 'תוצאות חיפוש: "מאליבו"' && v.input === 'מאליבו', v);

    // ---------- a long search text wraps instead of running off the screen ----------
    await page.evaluate(() => { showCategoriesView(); pushHistoryState('categories'); });
    await type('ארון אמבטיה תלוי לבן 80 עם מגירות ומראה גדולה');
    const titleBox = await page.evaluate(() => { const r = document.getElementById('current-category').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), width: window.innerWidth, pageWider: document.documentElement.scrollWidth > window.innerWidth }; });
    h.check('long results heading stays inside the screen', titleBox.left >= 0 && titleBox.right <= titleBox.width && !titleBox.pageWider, titleBox);
    await page.click('#site-search-clear');
    await page.waitForTimeout(350);

    // ---------- searching before the products arrived must not say "not found" ----------
    const early = await page.evaluate(() => {
        const keep = products.slice();
        products.length = 0; productsLoaded = false;
        currentSearchQuery = 'מאליבו';
        showProductsWithoutHistory('__search__', null);
        const text = document.querySelector('#no-products p').textContent.trim();
        keep.forEach((p) => products.push(p)); productsLoaded = true;
        applyProductsData('onSnapshot');
        return { text, after: document.querySelectorAll('#products-grid .product-card').length };
    });
    h.check('before the products arrive the message is "loading", not "not found"', early.text === 'המוצרים עדיין נטענים' && early.after > 0, early);
    await page.evaluate(() => { document.getElementById('site-search-input').blur(); showCategoriesView(); });

    // ---------- a hidden product is never found ----------
    const hiddenCheck = await page.evaluate(() => {
        const p = products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן');
        p.hidden = true;
        applyProductsData('onSnapshot');
        const names = Array.from(document.querySelectorAll('#products-grid .product-card .product-name')).map((e) => e.textContent.trim());
        p.hidden = false;
        applyProductsData('onSnapshot');
        return names;
    });
    h.check('a hidden product does not appear in the results', !hiddenCheck.includes('ארון אמבטיה מאליבו לבן'), hiddenCheck);

    // ---------- text typed by the visitor is shown as text ----------
    await type('<img src=x onerror=window.__hit=1>');
    v = await view();
    const hit = await page.evaluate(() => window.__hit === 1 || !!document.querySelector('#current-category img, #no-products img'));
    h.check('typed text is never run as page code', !hit && v.title.includes('<img'), { v, hit });
    h.check('no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
    await page.close();

    // ---------- first visit: the welcome window does not cover the field while typing in it ----------
    const fresh = await newPage();
    await fresh.goto(h.SITE, { waitUntil: 'domcontentloaded' });
    await fresh.waitForSelector('.product-card', { timeout: 60000 });
    await fresh.waitForFunction(() => document.getElementById('loading').style.display === 'none', null, { timeout: 30000 });
    const alreadyOpen = await fresh.evaluate(() => document.getElementById('welcome-popup').classList.contains('active'));
    if (!alreadyOpen) {
        await fresh.focus('#site-search-input');
        await fresh.keyboard.type('מא');
        await fresh.waitForTimeout(5500);
        const popup = await fresh.evaluate(() => ({ open: document.getElementById('welcome-popup').classList.contains('active'), focused: document.activeElement && document.activeElement.id }));
        h.check('welcome window stays closed while the visitor types in the search field', !popup.open && popup.focused === 'site-search-input', popup);
    } else {
        h.check('welcome window check skipped: it opened before the field could be reached', true);
    }
});
