// Spec item 2: the merge-tool price-list leftover is hidden and line breaks are kept.
const h = require('./_harness');

h.run(async (newPage) => {
    const page = await newPage();
    await h.openSite(page);

    const open = (name) => page.evaluate((n) => openProductModal(products.find((x) => x.name === n)), name);
    const desc = () => page.evaluate(() => {
        const el = document.querySelector('#modal-content .modal-product-description');
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { text: el.textContent, whiteSpace: cs.whiteSpace, height: el.getBoundingClientRect().height, lineHeight: parseFloat(cs.lineHeight) };
    });

    await open('ארון מגירות תלוי BOX');
    let d = await desc();
    h.check('BOX: no price-list leftover', !!d && !d.text.includes('מחירון') && !d.text.includes('7,000'), d);
    h.check('BOX: description text', !!d && d.text === "2 מגירות + בוצ'ר | כיור מונח מתנה", d);
    await page.evaluate(() => closeProductModal());

    await open('ארון אמבטיה מאליבו לבן');
    d = await desc();
    h.check('Malibu: no dangling heading', !!d && !d.text.includes('מחירון'), d);
    h.check('Malibu: white-space is pre-line', !!d && d.whiteSpace === 'pre-line', d);
    h.check('Malibu: two source lines render as two lines', !!d && d.height > 1.5 * d.lineHeight, d);
    await page.evaluate(() => closeProductModal());

    await page.evaluate(() => {
        products.push({ id: 'fx-nodesc', name: 'בלי תיאור', price: 10, description: '', images: [] });
        products.push({ id: 'fx-onlyheading', name: 'רק כותרת', price: 10, description: 'מחירון לפי מידה', images: [] });
    });
    await open('בלי תיאור');
    h.check('empty description renders no paragraph', (await desc()) === null, await desc());
    await page.evaluate(() => closeProductModal());
    await open('רק כותרת');
    h.check('heading-only description renders no paragraph', (await desc()) === null, await desc());
    h.check('no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
});
