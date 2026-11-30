// Spec items 21 (data layer), 22, 23 + Review Focus 1, 3, 5.
const h = require('./_harness');

const rows = (page) => page.evaluate(() => Array.from(document.querySelectorAll('#favorites-list .favorite-item')).map((r) => ({
    name: r.querySelector('.favorite-item-name').textContent.trim(),
    sel: (r.querySelector('.favorite-item-selection') || { textContent: '' }).textContent.trim(),
    qty: r.querySelector('.qty-value').textContent.trim(),
    price: r.querySelector('.favorite-item-price').textContent.replace(/\s+/g, ' ').trim()
})));
const clickInRow = (page, selText, selector) => page.evaluate(([t, s]) => {
    const row = Array.from(document.querySelectorAll('#favorites-list .favorite-item')).find((r) => (r.querySelector('.favorite-item-selection') || { textContent: '' }).textContent.includes(t));
    row.querySelector(s).click();
}, [selText, selector]);
const state = (page) => page.evaluate(() => ({
    count: document.getElementById('favorites-count').textContent.trim(),
    emptyVisible: getComputedStyle(document.getElementById('favorites-empty')).display !== 'none',
    emptyText: document.getElementById('favorites-empty').textContent.trim(),
    stored: (() => { try { return JSON.parse(localStorage.getItem('glasseria_favorites') || '[]'); } catch (e) { return 'blocked'; } })()
}));
const ids = (page) => page.evaluate(() => {
    const noOptions = (x) => !(x.sizes || []).length && !(x.colors || []).length;
    return {
        malibu: products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן').id,
        steel: products.find((x) => x.name === 'כיור נירוסטה מלבני STEEL').id,
        plain: products.find((x) => noOptions(x) && !x.hidePrice).id,
        plain2: products.filter((x) => noOptions(x) && !x.hidePrice)[1].id,
        quote: products.find((x) => x.hidePrice).id
    };
});
const heartActive = (page, id) => page.evaluate((pid) => {
    const p = products.find((x) => x.id === pid);
    return createProductCard(p, isProductInFavorites(pid), true).querySelector('.favorite-btn').classList.contains('active');
}, id);

h.run(async (newPage) => {
    // ---------- same product in two sizes ----------
    let page = await newPage();
    await h.openSite(page);
    let id = await ids(page);
    await page.evaluate((m) => { addToFavorites(m, '60', 'לבן', null); addToFavorites(m, '100', 'לבן', null); openFavoritesPanel(); }, id.malibu);
    let r = await rows(page);
    h.check('two sizes -> two rows', r.length === 2 && r[0].sel.includes('מידה: 60') && r[1].sel.includes('מידה: 100'), r);
    h.check('heart is active', await heartActive(page, id.malibu));
    await page.evaluate((m) => addToFavorites(m, '100', 'לבן', null), id.malibu);
    r = await rows(page);
    h.check('adding the same variant again raises its quantity', r.length === 2 && r[1].qty === '2' && r[0].qty === '1', r);
    await clickInRow(page, 'מידה: 60', '.qty-plus');
    r = await rows(page);
    h.check('+ changes only its own row', r.length === 2 && r[0].qty === '2' && r[1].qty === '2', r);
    await clickInRow(page, 'מידה: 60', '.favorite-item-remove');
    r = await rows(page);
    h.check('remove takes only its own row', r.length === 1 && r[0].sel.includes('מידה: 100'), r);
    h.check('heart stays active while one variant remains', await heartActive(page, id.malibu));
    await clickInRow(page, 'מידה: 100', '.favorite-item-remove');
    r = await rows(page);
    let st = await state(page);
    h.check('last row removed -> empty state', r.length === 0 && st.emptyVisible && st.emptyText.includes('עדיין לא בחרתם מוצרים') && st.count === '0', { r, st });
    h.check('heart no longer active', !(await heartActive(page, id.malibu)));

    // ---------- hidden product ----------
    await page.evaluate((x) => { addToFavorites(x, null, null, null); products.find((p) => p.id === x).hidden = true; applyProductsData('onSnapshot'); }, id.plain);
    st = await state(page);
    h.check('hidden product: counter 0 and empty state shown', st.count === '0' && st.emptyVisible, st);
    h.check('hidden product stays saved', Array.isArray(st.stored) && st.stored.length === 1 && st.stored[0].id === id.plain, st.stored);
    await page.evaluate((x) => { products.find((p) => p.id === x).hidden = false; applyProductsData('onSnapshot'); }, id.plain);
    st = await state(page);
    r = await rows(page);
    h.check('un-hidden product is back', st.count === '1' && r.length === 1, { st, r });

    // ---------- empty send ----------
    let dialogs = 0;
    page.on('dialog', (d) => { dialogs++; d.dismiss().catch(() => {}); });
    await page.evaluate(() => { clearFavorites(); });
    await h.captureWhatsApp(page);
    await page.click('#btn-whatsapp');
    await page.waitForTimeout(300);
    const msgState = await page.evaluate(() => { const el = document.getElementById('favorites-message'); return el ? { text: el.textContent.trim(), visible: getComputedStyle(el).display !== 'none', role: el.getAttribute('role') } : null; });
    h.check('empty send: no browser dialog', dialogs === 0, dialogs);
    h.check('empty send: message inside the panel', !!msgState && msgState.visible && msgState.text === 'נא לבחור מוצרים לפני שליחה' && msgState.role === 'status', msgState);

    // ---------- Review Focus 5: mixed list ----------
    const getText = await h.captureWhatsApp(page);
    const getInquiries = await h.captureInquiries(page);
    await page.evaluate((i) => {
        addToFavorites(i.malibu, '60', 'לבן', null);
        addToFavorites(i.malibu, '100', 'לבן', null);
        addToFavorites(i.steel, null, null, null);
        addToFavorites(i.quote, null, null, null);
        addToFavorites(i.plain2, null, null, null);
        products.find((p) => p.id === i.plain2).hidden = true;
        applyProductsData('onSnapshot');
        sendToWhatsApp();
    }, id);
    const msg = await getText();
    const lines = (msg || '').split('\n');
    h.check('mixed list: items numbered 1-4 only', /^1\. /m.test(msg) && /^4\. /m.test(msg) && !/^5\. /m.test(msg), msg);
    h.check('mixed list: exactly one "from" price line', lines.filter((l) => l.includes('החל מ-')).length === 1 && lines.some((l) => l.includes('מחיר: החל מ-₪1,140')), lines.filter((l) => l.includes('מחיר')));
    h.check('mixed list: hidden-price item', lines.some((l) => l.trim() === 'מחיר: קבל הצעת מחיר'), lines.filter((l) => l.includes('מחיר')));
    h.check('mixed list: total', (msg || '').includes('הערכת סה"כ: ₪4,040'), lines.filter((l) => l.includes('סה"כ')));
    const inq = await getInquiries();
    const doc = inq[inq.length - 1] || {};
    h.check('mixed list: inquiry shape', (doc.items || []).length === 4 && doc.itemCount === 4 && doc.totalValue === 4040 && Object.keys(doc).every((k) => h.ALLOWED_INQUIRY_KEYS.includes(k)), doc);
    h.check('mixed list: item keys', (doc.items || []).every((it) => Object.keys(it).sort().join() === 'color,name,price,quantity,size,sku'), doc.items);
    h.check('no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
    await page.close();

    // ---------- Review Focus 1: favourites saved in older shapes ----------
    page = await newPage();
    await h.openSite(page);
    id = await ids(page);
    await page.close();
    page = await newPage();
    await h.openSite(page, { storage: { glasseria_favorites: JSON.stringify([id.malibu]) } });
    await page.evaluate(() => openFavoritesPanel());
    r = await rows(page);
    h.check('old shape (plain id strings) loads as one row, quantity 1', r.length === 1 && r[0].qty === '1' && h.pageErrors(page).length === 0, { r, errors: h.pageErrors(page) });
    await page.evaluate(() => document.querySelector('#favorites-list .favorite-item-remove').click());
    h.check('old shape: row can be removed', (await rows(page)).length === 0);
    await page.close();
    page = await newPage();
    await h.openSite(page, { storage: { glasseria_favorites: JSON.stringify([{ id: id.malibu, selectedSize: 'לא קיים', selectedColor: null }]) } });
    await page.evaluate(() => openFavoritesPanel());
    r = await rows(page);
    h.check('a saved size that no longer exists: one row at the base price', r.length === 1 && r[0].price === '₪1,250' && h.pageErrors(page).length === 0, { r, errors: h.pageErrors(page) });
    await page.close();

    // ---------- Review Focus 3: storage blocked ----------
    page = await newPage();
    await h.openSite(page, { blockStorage: true });
    const getText3 = await h.captureWhatsApp(page);
    await h.captureInquiries(page);
    await page.evaluate((m) => { addToFavorites(m, '80', 'לבן', null); openFavoritesPanel(); sendToWhatsApp(); }, id.malibu);
    r = await rows(page);
    const msg3 = await getText3();
    h.check('storage blocked: favourite works for the session', r.length === 1 && !!msg3 && msg3.includes('מידה: 80'), { r, msg3 });
    h.check('storage blocked: no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
});
