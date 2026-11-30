// Findings of the phase 1 review round (look regressions and one edge case).
const h = require('./_harness');

const FX_DEL = { id: 'fx-del', name: 'בדיקה מוצר שנמחק', sku: 'FXD', price: 300, sizes: ['S', 'M'], images: [] };

h.run(async (newPage) => {
    const page = await newPage();
    await h.openSite(page);
    await page.evaluate((fx) => { products.push(fx); }, FX_DEL);

    // ---------- the close button of the selection window never sits on the product name ----------
    const overlaps = await page.evaluate(() => {
        const withChoice = products.filter((p) => !p.hidden && !p.outOfStock && ((p.sizes || []).length > 1 || (p.colors || []).length > 1));
        const longest = withChoice.slice().sort((a, b) => (b.name || '').length - (a.name || '').length).slice(0, 8);
        const bad = [];
        longest.forEach((p) => {
            openSelectionModal(p, null);
            const btn = document.querySelector('.selection-modal-close').getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(document.getElementById('selection-modal-name'));
            const hit = Array.from(range.getClientRects()).some((r) => r.left < btn.right && r.right > btn.left && r.top < btn.bottom && r.bottom > btn.top);
            if (hit) bad.push(p.name);
            closeSelectionModal();
        });
        return { checked: longest.length, bad };
    });
    h.check('close button does not cover the product name (8 longest names)', overlaps.checked === 8 && overlaps.bad.length === 0, overlaps);

    // ---------- "החל מ-" on a card and in the favourites list looks like the price itself ----------
    const card = await page.evaluate(() => {
        const p = products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן');
        const el = createProductCard(p, false, true).querySelector('.product-price');
        return { text: el.textContent.replace(/\s+/g, ' ').trim(), styledPrefix: !!el.querySelector('.price-prefix') };
    });
    h.check('card: "החל מ-" is plain text, same look as the price', card.text === 'החל מ-₪1,250' && !card.styledPrefix, card);
    const row = await page.evaluate(() => {
        const p = products.find((x) => x.name === 'כיור נירוסטה מלבני STEEL');
        addToFavorites(p.id, null, null, null);
        openFavoritesPanel();
        const el = document.querySelector('#favorites-list .favorite-item .favorite-item-price');
        const out = { text: el.textContent.replace(/\s+/g, ' ').trim(), styledPrefix: !!el.querySelector('.price-prefix') };
        closeFavoritesPanel();
        removeAllFavoritesOf(p.id);
        return out;
    });
    h.check('favourites row: "החל מ-" is plain text', row.text === 'החל מ-₪1,140' && !row.styledPrefix, row);
    const modal = await page.evaluate(() => {
        openProductModal(products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן'));
        const el = document.getElementById('modal-dynamic-price');
        return { text: el.textContent.replace(/\s+/g, ' ').trim(), styledPrefix: !!el.querySelector('.price-prefix') };
    });
    h.check('product window: "החל מ-" keeps its small prefix look', modal.text === 'החל מ-₪1,250' && modal.styledPrefix, modal);

    // ---------- product window button: red only when it really says "remove" ----------
    const btnState = () => page.evaluate(() => {
        const b = document.querySelector('#modal-content .modal-favorite-btn');
        return { label: b.querySelector('.modal-favorite-label').textContent.trim(), active: b.classList.contains('active') };
    });
    await page.evaluate(() => {
        const p = products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן');
        addToFavorites(p.id, '60', 'לבן', null);
    });
    let b = await btnState();
    h.check('listed product with a choice: button says add and is not red (live update)', b.label === 'הוסף למועדפים' && !b.active, b);
    await page.evaluate(() => { closeProductModal(); openProductModal(products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן')); });
    b = await btnState();
    h.check('listed product with a choice: same after reopening the window', b.label === 'הוסף למועדפים' && !b.active, b);
    await page.evaluate(() => {
        closeProductModal();
        const plain = products.find((x) => !(x.sizes || []).length && !(x.colors || []).length && !x.hidePrice && !x.outOfStock && !x.hidden);
        addToFavorites(plain.id, null, null, null);
        openProductModal(plain);
    });
    b = await btnState();
    h.check('listed product without a choice: button says remove and is red', b.label === 'הסר מהמועדפים' && b.active, b);
    await page.evaluate(() => document.querySelector('#modal-content .modal-favorite-btn').click());
    b = await btnState();
    h.check('after removing: button says add and is not red', b.label === 'הוסף למועדפים' && !b.active, b);
    await page.evaluate(() => closeProductModal());

    // ---------- product deleted while the selection window is open ----------
    await page.evaluate(() => {
        openProductModal(products.find((x) => x.id === 'fx-del'));
        document.querySelector('#modal-content .modal-favorite-btn').click();
    });
    await page.waitForTimeout(200);
    const opened = await page.evaluate(() => document.getElementById('selection-modal').classList.contains('active'));
    h.check('selection window opened for the fixture', opened);
    await page.evaluate(() => {
        products.splice(products.findIndex((x) => x.id === 'fx-del'), 1);
        Array.from(document.querySelectorAll('#selection-sizes .selection-option')).find((o) => o.textContent.trim() === 'M').click();
        document.getElementById('btn-add-favorite').click();
    });
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => ({
        animation: !!document.querySelector('.favorites-success-overlay'),
        saved: favorites.filter((f) => f.id === 'fx-del').length,
        selectionOpen: document.getElementById('selection-modal').classList.contains('active'),
        productOpen: document.getElementById('product-modal').classList.contains('active'),
        bodyLocked: document.body.style.position === 'fixed'
    }));
    h.check('deleted product: nothing saved and no "added" animation', !after.animation && after.saved === 0, after);
    h.check('deleted product: both windows closed and the page scrolls again', !after.selectionOpen && !after.productOpen && !after.bodyLocked, after);
    h.check('no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
});
