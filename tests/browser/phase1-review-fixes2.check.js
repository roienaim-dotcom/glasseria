// Findings of the second half of the phase 1 review round.
const h = require('./_harness');

const FX_SALE_ONE = { id: 'fx-sale-one', name: 'בדיקה מבצע צבע יחיד', sku: 'FXS1', price: 400, salePrice: 350, colors: ['כרום'], colorsPrices: [{ color: 'כרום', price: 400 }], images: [] };
const FX_SALE_SIZES = { id: 'fx-sale-sizes', name: 'בדיקה מבצע מידות', sku: 'FXS2', price: 1250, salePrice: 1000, sizes: ['60', '80', '100'], colors: ['לבן'],
    sizesPrices: [{ size: '60', price: 1250 }, { size: '80', price: 1450 }, { size: '100', price: 1650 }], images: [] };
const FX_AB = { id: 'fx-ab2', name: 'בדיקה תגים בלי מחיר', sku: 'FXAB2', price: 500, sizes: ['A', 'B'], colors: ['X', 'Y'], images: [] };
const FX_GONE = { id: 'fx-gone', name: 'בדיקה מוצר שנעלם', sku: 'FXG', price: 300, sizes: ['S', 'M'], images: [] };
const FX_HIDE = { id: 'fx-hide', name: 'בדיקה מוצר שהוסתר', sku: 'FXH', price: 300, sizes: ['S', 'M'], images: [] };

const t = (el) => el.textContent.replace(/\s+/g, ' ').trim();

h.run(async (newPage) => {
    let page = await newPage();
    await h.openSite(page);
    await page.evaluate((fx) => { fx.forEach((f) => products.push(f)); }, [FX_SALE_ONE, FX_SALE_SIZES, FX_AB, FX_GONE, FX_HIDE]);
    const getText = await h.captureWhatsApp(page);
    const getInquiries = await h.captureInquiries(page);

    const cardPrice = (id) => page.evaluate((pid) => {
        const el = createProductCard(products.find((x) => x.id === pid), false, true).querySelector('.product-price');
        return { text: el.textContent.replace(/\s+/g, ' ').trim(), sale: (el.querySelector('.price-sale') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), original: (el.querySelector('.price-original') || { textContent: '' }).textContent.trim() };
    }, id);
    const modalPrice = () => page.evaluate(() => {
        const el = document.getElementById('modal-dynamic-price');
        return { text: el.textContent.replace(/\s+/g, ' ').trim(), sale: (el.querySelector('.price-sale') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), original: (el.querySelector('.price-original') || { textContent: '' }).textContent.trim() };
    });
    const rowsOf = (id) => page.evaluate((pid) => {
        openFavoritesPanel();
        const name = products.find((x) => x.id === pid).name;
        const out = Array.from(document.querySelectorAll('#favorites-list .favorite-item')).filter((r) => r.querySelector('.favorite-item-name').textContent.trim() === name)
            .map((r) => r.querySelector('.favorite-item-price').textContent.replace(/\s+/g, ' ').trim());
        closeFavoritesPanel();
        return out;
    }, id);
    const tapOption = (container, value) => page.evaluate(([c, v]) => { Array.from(document.querySelectorAll(c)).find((e) => e.textContent.trim() === v).click(); }, [container, value]);

    // ---------- a sale price is the same on the card, in the windows, in the list and in the inquiry ----------
    let c = await cardPrice('fx-sale-one');
    h.check('sale, single colour: card shows the struck price and the sale price', c.original === '₪400' && c.sale === '₪350', c);
    await page.evaluate(() => openProductModal(products.find((x) => x.id === 'fx-sale-one')));
    let m = await modalPrice();
    h.check('sale, single colour: product window shows the same', m.original === '₪400' && m.sale === '₪350', m);
    await page.evaluate(() => document.querySelector('#modal-content .modal-favorite-btn').click());
    await page.waitForTimeout(2000);
    let rows = await rowsOf('fx-sale-one');
    h.check('sale, single colour: favourites row shows the sale price', rows.length === 1 && rows[0] === '₪350', rows);

    c = await cardPrice('fx-sale-sizes');
    h.check('sale with size prices: card shows struck regular price and "from" the sale price', c.original === '₪1,250' && c.sale === 'החל מ-₪1,000', c);
    await page.evaluate(() => openProductModal(products.find((x) => x.id === 'fx-sale-sizes')));
    m = await modalPrice();
    h.check('sale with size prices: product window, nothing chosen', m.original === '₪1,250' && m.sale === 'החל מ-₪1,000', m);
    await tapOption('#modal-content .size-option', '100');
    m = await modalPrice();
    h.check('sale with size prices: a dearer size shows its own price, no struck price', m.text === '₪1,650' && m.original === '', m);
    await tapOption('#modal-content .size-option', '60');
    m = await modalPrice();
    h.check('sale with size prices: the size at the regular price shows the sale price', m.original === '₪1,250' && m.sale === '₪1,000', m);
    await page.evaluate(() => closeProductModal());
    // add without choosing a size (card heart -> selection window -> confirm)
    await page.evaluate(() => { const p = products.find((x) => x.id === 'fx-sale-sizes'); createProductCard(p, false, true).querySelector('.favorite-btn').click(); });
    await page.waitForTimeout(200);
    const selPrice = await page.evaluate(() => document.getElementById('selection-modal-price').textContent.replace(/\s+/g, ' ').trim());
    h.check('sale with size prices: selection window, nothing chosen', selPrice === 'החל מ-₪1,000', selPrice);
    await page.evaluate(() => document.getElementById('btn-add-favorite').click());
    await page.waitForTimeout(300);
    rows = await rowsOf('fx-sale-sizes');
    h.check('sale with size prices: favourites row without a size', rows.length === 1 && rows[0] === 'החל מ-₪1,000', rows);
    await page.evaluate(() => sendToWhatsApp());
    const msg = await getText();
    const inq = await getInquiries();
    const items = ((inq[inq.length - 1] || {}).items || []);
    const one = items.find((i) => i.sku === 'FXS1') || {};
    const sizes = items.find((i) => i.sku === 'FXS2') || {};
    h.check('sale: WhatsApp text carries the sale prices', !!msg && msg.includes('מחיר: ₪350') && msg.includes('מחיר: החל מ-₪1,000'), (msg || '').split('\n').filter((l) => l.includes('מחיר')));
    h.check('sale: the saved inquiry carries the sale prices', one.price === 350 && one.color === 'כרום' && sizes.price === 1000, items);
    await page.evaluate(() => clearFavorites());

    // ---------- tags without a price of their own keep their old size ----------
    await page.evaluate(() => openProductModal(products.find((x) => x.id === 'fx-ab2')));
    const borders = await page.evaluate(() => {
        const plain = document.querySelector('#modal-content .color-option');
        return { plain: getComputedStyle(plain).borderTopWidth, hasPrice: plain.classList.contains('has-price') };
    });
    h.check('tag without its own price has no extra border (same size as before)', borders.plain === '0px' && !borders.hasPrice, borders);
    await page.evaluate(() => closeProductModal());
    await page.evaluate(() => openProductModal(products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן')));
    const priced = await page.evaluate(() => getComputedStyle(document.querySelector('#modal-content .size-option.has-price')).borderTopWidth);
    h.check('tag with its own price keeps its border', priced === '2px', priced);
    await page.evaluate(() => closeProductModal());

    // ---------- selection window: confirm button always on screen, opens at its top ----------
    const layout = async (name, entries) => {
        await page.evaluate(([n, k]) => {
            const p = products.find((x) => x.name === n);
            removeAllFavoritesOf(p.id);
            (p.sizes || []).slice(0, k).forEach((s) => addToFavorites(p.id, s, (p.colors || []).length === 1 ? p.colors[0] : null, null));
            openSelectionModal(p, null);
        }, [name, entries]);
        await page.waitForTimeout(450); // the window slides in
        return page.evaluate(() => {
            const vh = window.innerHeight;
            const r = (sel) => document.querySelector(sel).getBoundingClientRect();
            const btn = r('#btn-add-favorite'), close = r('.selection-modal-close'), box = r('.selection-modal');
            const body = document.querySelector('#selection-modal .selection-modal-body');
            return { vh, btnBottom: Math.round(btn.bottom), btnTop: Math.round(btn.top), closeTop: Math.round(close.top), boxTop: Math.round(box.top), boxBottom: Math.round(box.bottom), bodyScrolls: body.scrollHeight > body.clientHeight + 1, bodyOverflow: getComputedStyle(body).overflowY };
        });
    };
    const inView = (l) => l.btnTop >= 0 && l.btnBottom <= l.vh && l.closeTop >= l.boxTop && l.boxTop >= 0 && l.boxBottom <= l.vh;
    let l = await layout('ארון אמבטיה מאליבו לבן', 3);
    h.check('"already in list" with 3 rows: confirm and close buttons are on screen', inView(l), l);
    await page.evaluate(() => closeSelectionModal());
    const many = await page.evaluate(() => { const p = products.filter((x) => !x.hidden && !x.outOfStock).sort((a, b) => (b.sizes || []).length - (a.sizes || []).length)[0]; return { name: p.name, sizes: (p.sizes || []).length }; });
    l = await layout(many.name, 0);
    h.check('product with the most sizes (' + many.sizes + '): confirm and close buttons are on screen', inView(l) && l.bodyOverflow === 'auto', l);
    l = await layout(many.name, 6);
    h.check('same product with 6 saved rows: buttons still on screen, the middle scrolls', inView(l) && l.bodyScrolls, l);
    // scrolled down, closed, opened again -> starts at the top
    const reopened = await page.evaluate((n) => {
        const body = document.querySelector('#selection-modal .selection-modal-body');
        body.scrollTop = 400;
        const scrolled = body.scrollTop;
        closeSelectionModal();
        openSelectionModal(products.find((x) => x.name === n), null);
        return { scrolled, after: document.querySelector('#selection-modal .selection-modal-body').scrollTop };
    }, many.name);
    h.check('the window opens at its top even if it was scrolled last time', reopened.scrolled > 0 && reopened.after === 0, reopened);

    // ---------- remove button: a word, not a second "x"; a double tap removes one row ----------
    const removeBtn = await page.evaluate(() => {
        const b = document.querySelector('#selection-existing .selection-existing-remove');
        const r = b.getBoundingClientRect();
        return { text: b.textContent.trim(), label: b.getAttribute('aria-label'), height: Math.round(r.height) };
    });
    h.check('remove button says "הסר" and is large enough to tap', removeBtn.text === 'הסר' && removeBtn.label === 'הסר מהרשימה' && removeBtn.height >= 44, removeBtn);
    const afterDouble = await page.evaluate((n) => {
        const p = products.find((x) => x.name === n);
        const before = getFavoritesOf(p.id).length;
        document.querySelector('#selection-existing .selection-existing-remove').click();
        const second = document.querySelector('#selection-existing .selection-existing-remove');
        if (second) second.click();
        return { before, after: getFavoritesOf(p.id).length };
    }, many.name);
    h.check('two immediate taps on remove take off one row only', afterDouble.before === 6 && afterDouble.after === 5, afterDouble);
    await page.waitForTimeout(500);
    const afterWait = await page.evaluate((n) => {
        const p = products.find((x) => x.name === n);
        document.querySelector('#selection-existing .selection-existing-remove').click();
        const left = getFavoritesOf(p.id).length;
        closeSelectionModal();
        removeAllFavoritesOf(p.id);
        return left;
    }, many.name);
    h.check('a later tap removes the next row normally', afterWait === 4, afterWait);

    // ---------- product deleted / hidden while a window is open ----------
    const goneState = () => page.evaluate(() => ({
        animation: !!document.querySelector('.favorites-success-overlay'),
        saved: favorites.filter((f) => f.id === 'fx-gone' || f.id === 'fx-hide').length,
        selectionOpen: document.getElementById('selection-modal').classList.contains('active'),
        productOpen: document.getElementById('product-modal').classList.contains('active'),
        bodyLocked: document.body.style.position === 'fixed'
    }));
    await page.evaluate(() => {
        openProductModal(products.find((x) => x.id === 'fx-gone'));
        Array.from(document.querySelectorAll('#modal-content .size-option')).find((o) => o.textContent.trim() === 'M').click();
        products.splice(products.findIndex((x) => x.id === 'fx-gone'), 1);
        document.querySelector('#modal-content .modal-favorite-btn').click();
    });
    await page.waitForTimeout(300);
    let g = await goneState();
    h.check('deleted while the product window is open: nothing saved, no animation, window closed', !g.animation && g.saved === 0 && !g.productOpen && !g.bodyLocked, g);
    await page.evaluate(() => {
        openProductModal(products.find((x) => x.id === 'fx-hide'));
        document.querySelector('#modal-content .modal-favorite-btn').click();
    });
    await page.waitForTimeout(200);
    await page.evaluate(() => {
        products.find((x) => x.id === 'fx-hide').hidden = true;
        Array.from(document.querySelectorAll('#selection-sizes .selection-option')).find((o) => o.textContent.trim() === 'S').click();
        document.getElementById('btn-add-favorite').click();
    });
    await page.waitForTimeout(300);
    g = await goneState();
    h.check('hidden while the selection window is open: nothing saved, no animation, both closed', !g.animation && g.saved === 0 && !g.selectionOpen && !g.productOpen && !g.bodyLocked, g);

    // ---------- product window closed during the "added" animation: the page must not jump later ----------
    await page.evaluate(() => {
        const plain = products.find((x) => !(x.sizes || []).length && !(x.colors || []).length && !x.hidePrice && !x.outOfStock && !x.hidden);
        openProductModal(plain);
        document.querySelector('#modal-content .modal-favorite-btn').click();
        closeProductModal();
        window.scrollTo(0, 500);
    });
    await page.waitForTimeout(900); // the page scrolls smoothly; let it settle first
    const y1 = await page.evaluate(() => window.scrollY);
    await page.waitForTimeout(1500); // past the end of the animation (1.5s after the add)
    const y2 = await page.evaluate(() => window.scrollY);
    h.check('closing the window during the animation: the page stays where the visitor scrolled', y1 > 0 && y2 === y1, { y1, y2 });
    h.check('no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
    await page.close();

    // ---------- lead form: trap field is emptied after a send; the clock runs from the first opening ----------
    page = await newPage();
    await h.openSite(page);
    const getInq2 = await h.captureInquiries(page);
    await page.evaluate(() => openLeadModal(false));
    await page.waitForTimeout(2500);
    await page.fill('#lead-name', 'ראשון');
    await page.fill('#lead-phone', '0501234567');
    await page.evaluate(() => { document.getElementById('lead-f7').value = 'x'; });
    await page.click('#lead-submit-btn');
    await page.waitForTimeout(400);
    await page.evaluate(() => { closeLeadModal(); openLeadModal(false); });
    await page.waitForTimeout(2500);
    await page.fill('#lead-name', 'שני');
    await page.fill('#lead-phone', '0501234567');
    await page.click('#lead-submit-btn');
    await page.waitForTimeout(400);
    let docs = await getInq2();
    h.check('first send (trap filled) is marked', docs.length === 2 && docs[0].customerNote === '[חשוד כרובוט]', docs.map((d) => d.customerNote));
    h.check('the next send from the same page is not marked', docs.length === 2 && !('customerNote' in docs[1]), docs.map((d) => d.customerNote));
    await page.close();

    // ---------- broken values in the browser storage must not take the site down ----------
    const broken = ['{"id":"abc"}', '5', 'true', '[null,{"id":"zzz"}]', '"text"', '[[1,2],7]'];
    for (const value of broken) {
        page = await newPage();
        let loaded = true;
        try { await h.openSite(page, { storage: { glasseria_favorites: value } }); } catch (e) { loaded = false; }
        const state = loaded ? await page.evaluate(() => ({ cards: document.querySelectorAll('.product-card').length, count: document.getElementById('favorites-count').textContent.trim() })) : null;
        h.check('saved value ' + value + ': the site loads with an empty list', loaded && state.cards > 0 && state.count === '0' && h.pageErrors(page).length === 0, { state, errors: h.pageErrors(page) });
        await page.close();
    }
});
