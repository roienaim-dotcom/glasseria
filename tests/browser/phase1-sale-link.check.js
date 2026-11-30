// Spec item 17: the "מבצעים" link in the menu follows the products. It appears when a
// product goes on sale after the menu was already drawn, and disappears when no sale is left.
const h = require('./_harness');

h.run(async (newPage) => {
    const page = await newPage();
    await h.openSite(page);

    const nav = () => page.evaluate(() => {
        const one = (sel) => { const el = document.querySelector(sel); return el ? el.textContent.trim() : null; };
        const active = Array.from(document.querySelectorAll('#mobile-nav .nav-link.active')).map((l) => l.dataset.category);
        return {
            mobile: one('#mobile-nav .nav-sale'),
            desktop: one('#main-nav .nav-sale'),
            active,
            links: document.querySelectorAll('#mobile-nav .nav-link').length,
            realSales: products.filter((p) => !p.hidden && hasActiveSale(p)).length
        };
    });

    // ---------- live data ----------
    let n = await nav();
    h.check('menu matches the live data (link shown only if some product is on sale)', (n.realSales > 0) === (n.mobile !== null) && (n.realSales > 0) === (n.desktop !== null), n);
    h.check('"הכל" is the active link on the home page', n.active.length === 1 && n.active[0] === 'all', n);

    // Put every real sale aside so the rest of the check starts from "no sales"
    await page.evaluate(() => { products.forEach((p) => { if (hasActiveSale(p)) p.salePrice = null; }); applyProductsData('onSnapshot'); });
    n = await nav();
    h.check('no product on sale -> no link in the menu', n.mobile === null && n.desktop === null, n);
    const linksBefore = n.links;

    // ---------- a product goes on sale after the menu was drawn ----------
    const target = await page.evaluate(() => {
        const p = products.find((x) => !x.hidden && !x.hidePrice && Number(x.price) > 100);
        p.salePrice = Number(p.price) - 50;
        applyProductsData('onSnapshot');
        return { id: p.id, name: p.name };
    });
    n = await nav();
    h.check('the link appears in the phone menu', !!n.mobile && n.mobile.includes('מבצעים'), n);
    h.check('the link appears in the desktop menu', !!n.desktop && n.desktop.includes('מבצעים'), n);
    h.check('exactly one link was added', n.links === linksBefore + 1, { before: linksBefore, after: n.links });
    h.check('"הכל" stays the active link', n.active.length === 1 && n.active[0] === 'all', n);

    // ---------- tapping it shows the sale page ----------
    await page.evaluate(() => document.querySelector('#mobile-nav .nav-sale').click());
    await page.waitForTimeout(300);
    const salePage = await page.evaluate(() => ({
        title: currentCategoryTitle.textContent.trim(),
        cards: document.querySelectorAll('#products-grid .product-card').length,
        names: Array.from(document.querySelectorAll('#products-grid .product-card .product-name')).map((e) => e.textContent.trim())
    }));
    h.check('the sale page opens with its heading and exactly the one product', salePage.title === 'מבצעים' && salePage.cards === 1, salePage);
    n = await nav();
    h.check('the sale link is the active one on the sale page', n.active.length === 1 && n.active[0] === '__sale__', n);

    // a background update while on the sale page keeps the page and the active link
    await page.evaluate(() => applyProductsData('onSnapshot'));
    n = await nav();
    const still = await page.evaluate(() => ({ title: currentCategoryTitle.textContent.trim(), cards: document.querySelectorAll('#products-grid .product-card').length }));
    h.check('background update on the sale page: page and active link unchanged', still.title === 'מבצעים' && still.cards === 1 && n.active.length === 1 && n.active[0] === '__sale__', { still, n });

    // ---------- active link is kept inside a regular category ----------
    const catId = await page.evaluate(() => {
        const withProducts = categories.find((c) => products.some((p) => !p.hidden && p.categoryId === c.id));
        showProductsWithoutHistory(withProducts.id, null);
        return withProducts.id;
    });
    await page.evaluate(() => applyProductsData('onSnapshot'));
    n = await nav();
    h.check('inside a category the category link stays active after an update', n.active.length === 1 && n.active[0] === catId && !!n.mobile, { n, catId });

    // ---------- the sale ends ----------
    await page.evaluate((id) => { products.find((p) => p.id === id).salePrice = null; applyProductsData('onSnapshot'); }, target.id);
    n = await nav();
    h.check('sale removed -> the link is gone from both menus', n.mobile === null && n.desktop === null && n.links === linksBefore, n);
    h.check('category link is still active after the link was removed', n.active.length === 1 && n.active[0] === catId, n);

    // ---------- menu links still work after being redrawn ----------
    await page.evaluate(() => document.querySelector('#mobile-nav .nav-link[data-category="all"]').click());
    await page.waitForTimeout(300);
    const home = await page.evaluate(() => ({ view: currentView, catsVisible: getComputedStyle(document.getElementById('categories')).display !== 'none' }));
    h.check('"הכל" still leads home after the menu was redrawn', home.view === 'categories' && home.catsVisible, home);
    h.check('no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
});
