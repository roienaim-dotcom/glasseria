// Spec item 3: every shown price is the cheapest price a selection can reach.
const h = require('./_harness');

const PARTIAL = { id: 'fx-partial', name: 'בדיקה חלקית', sku: 'FX1', price: 200, sizes: ['A', 'B'], colors: ['X', 'Y'], images: [],
    variantPrices: [{ size: 'A', color: 'X', price: 100 }, { size: 'A', color: 'Y', price: 120 }, { size: 'B', color: 'X', price: 150 }] };

h.run(async (newPage) => {
    const page = await newPage();
    await h.openSite(page);

    const cardPrice = (name, price) => page.evaluate(([n, p]) => {
        const prod = products.find((x) => x.name === n && (p == null || Number(x.price) === p));
        return createProductCard(prod, false, true).querySelector('.product-price').textContent.replace(/\s+/g, ' ').trim();
    }, [name, price]);
    const openModal = (name, price) => page.evaluate(([n, p]) => {
        const prod = products.find((x) => x.name === n && (p == null || Number(x.price) === p));
        openProductModal(prod);
    }, [name, price]);
    const modalPrice = () => page.evaluate(() => document.getElementById('modal-dynamic-price').textContent.replace(/\s+/g, ' ').trim());
    const tap = (selector, value) => page.evaluate(([s, v]) => {
        const el = Array.from(document.querySelectorAll(s)).find((e) => v == null || e.textContent.trim() === v);
        el.click();
    }, [selector, value]);
    const closeModal = () => page.evaluate(() => closeProductModal());

    // STEEL sink: colours 1,140-1,240, stale base price 2,300
    h.check('STEEL card shows the cheapest colour', await cardPrice('כיור נירוסטה מלבני STEEL') === 'החל מ-₪1,140', await cardPrice('כיור נירוסטה מלבני STEEL'));
    await openModal('כיור נירוסטה מלבני STEEL');
    await page.waitForTimeout(100);
    h.check('STEEL window, nothing chosen', await modalPrice() === 'החל מ-₪1,140', await modalPrice());
    await tap('#modal-content .color-option', 'נירוסטה מוברשת');
    h.check('STEEL window, first colour chosen', await modalPrice() === '₪1,140', await modalPrice());
    await closeModal();

    // Malibu: three sizes with their own prices, one colour
    h.check('Malibu card', await cardPrice('ארון אמבטיה מאליבו לבן') === 'החל מ-₪1,250', await cardPrice('ארון אמבטיה מאליבו לבן'));
    await openModal('ארון אמבטיה מאליבו לבן');
    await page.waitForTimeout(100);
    await tap('#modal-content .size-option', '100');
    h.check('Malibu window, size 100', await modalPrice() === '₪1,650', await modalPrice());
    await closeModal();

    // Corner shower: variant prices win, single price, no prefix
    h.check('corner shower card has no "from" prefix', await cardPrice('מקלחון פינתי', 850) === '₪850', await cardPrice('מקלחון פינתי', 850));

    // Partial selection on a product with incomplete variant prices (in memory only)
    await page.evaluate((fx) => { products.push(fx); }, PARTIAL);
    await openModal('בדיקה חלקית');
    await page.waitForTimeout(100);
    h.check('partial: nothing chosen', await modalPrice() === 'החל מ-₪100', await modalPrice());
    await tap('#modal-content .size-option', 'B');
    h.check('partial: size B only', await modalPrice() === 'החל מ-₪150', await modalPrice());
    await tap('#modal-content .size-option', 'A');
    await tap('#modal-content .color-option', 'Y');
    h.check('partial: A + Y', await modalPrice() === '₪120', await modalPrice());
    await closeModal();

    // Unselected favourite keeps the "from" wording all the way to the message and the inquiry
    const getText = await h.captureWhatsApp(page);
    const getInquiries = await h.captureInquiries(page);
    await page.evaluate(() => {
        const steel = products.find((x) => x.name === 'כיור נירוסטה מלבני STEEL');
        addToFavorites(steel.id, null, null, null);
        openFavoritesPanel();
    });
    const rowPrice = await page.evaluate(() => document.querySelector('.favorite-item .favorite-item-price').textContent.replace(/\s+/g, ' ').trim());
    h.check('favourites row price', rowPrice === 'החל מ-₪1,140', rowPrice);
    await page.evaluate(() => sendToWhatsApp());
    const msg = await getText();
    h.check('WhatsApp line', !!msg && msg.includes('מחיר: החל מ-₪1,140'), msg);
    const inq = await getInquiries();
    h.check('inquiry item price is the number 1140', inq.length === 1 && inq[0].items[0].price === 1140, inq);
    h.check('inquiry total', inq.length === 1 && inq[0].totalValue === 1140, inq);
    h.check('no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
});
