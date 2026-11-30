// Spec items 1 and 21 (what the customer sees) + Review Focus 2, 4.
const h = require('./_harness');

const FX_AB = { id: 'fx-ab', name: 'בדיקה שני ממדים', sku: 'FXAB', price: 500, sizes: ['A', 'B'], colors: ['X', 'Y'], images: [] };
const FX_QUOTES = { id: 'fx-quotes', name: 'בדיקה מירכאות', sku: 'FXQ', price: 900, sizes: ['90 ס"מ', '120 ס"מ'], colors: ["עץ מלא בוצ'ר", 'לבן'], images: [],
    sizesPrices: [{ size: '90 ס"מ', price: 900 }, { size: '120 ס"מ', price: 1200 }] };
const FX_SIZES = { id: 'fx-sizes', name: 'בדיקה מידות בלבד', sku: 'FXS', price: 300, sizes: ['S', 'M'], images: [] };

h.run(async (newPage) => {
    const page = await newPage();
    await h.openSite(page);
    await page.evaluate((fx) => { fx.forEach((f) => products.push(f)); }, [FX_AB, FX_QUOTES, FX_SIZES]);

    const open = (name) => page.evaluate((n) => openProductModal(products.find((x) => x.name === n)), name);
    const tapIn = (container, value) => page.evaluate(([c, v]) => {
        const el = Array.from(document.querySelectorAll(c)).find((e) => e.textContent.trim() === v);
        if (!el) throw new Error('option not found: ' + v + ' in ' + c);
        el.click();
    }, [container, value]);
    const tagState = (container, value) => page.evaluate(([c, v]) => {
        const el = Array.from(document.querySelectorAll(c)).find((e) => e.textContent.trim() === v);
        return el ? { active: el.classList.contains('active') || el.classList.contains('selected'), bg: getComputedStyle(el).backgroundColor } : null;
    }, [container, value]);
    const modalPrice = () => page.evaluate(() => document.getElementById('modal-dynamic-price').textContent.replace(/\s+/g, ' ').trim());
    const sel = () => page.evaluate(() => {
        const m = document.getElementById('selection-modal');
        const priceEl = document.getElementById('selection-modal-price');
        const existing = document.getElementById('selection-existing');
        return {
            open: m.classList.contains('active'),
            selected: Array.from(m.querySelectorAll('.selection-option.selected')).map((b) => b.textContent.trim()),
            price: priceEl && getComputedStyle(priceEl).display !== 'none' ? priceEl.textContent.replace(/\s+/g, ' ').trim() : null,
            existing: existing && getComputedStyle(existing).display !== 'none' ? existing.textContent.replace(/\s+/g, ' ').trim() : '',
            button: document.getElementById('btn-add-favorite').textContent.replace(/\s+/g, ' ').trim()
        };
    });
    const favsOf = (name) => page.evaluate((n) => { const p = products.find((x) => x.name === n); return favorites.filter((f) => f.id === p.id); }, name);
    const heartOnCard = (name) => page.evaluate((n) => {
        const p = products.find((x) => x.name === n);
        createProductCard(p, isProductInFavorites(p.id), true).querySelector('.favorite-btn').click();
    }, name);
    const productModalOpen = () => page.evaluate(() => document.getElementById('product-modal').classList.contains('active'));
    const removeExisting = (textPart) => page.evaluate((t) => {
        const row = Array.from(document.querySelectorAll('#selection-existing .selection-existing-item')).find((r) => r.textContent.includes(t));
        row.querySelector('button').click();
    }, textPart);

    // ---------- Malibu: size chosen in the product window is saved ----------
    await open('ארון אמבטיה מאליבו לבן');
    await page.waitForTimeout(100);
    let s = await tagState('#modal-content .color-option', 'לבן');
    h.check('single colour is selected automatically', !!s && s.active, s);
    h.check('price before choosing a size', await modalPrice() === 'החל מ-₪1,250', await modalPrice());
    await tapIn('#modal-content .size-option', '100');
    await page.waitForTimeout(350); // the tag colour changes with a 0.2s transition
    s = await tagState('#modal-content .size-option', '100');
    h.check('tapped size looks selected', !!s && s.active && s.bg === 'rgb(26, 26, 26)', s);
    h.check('price after choosing size 100', await modalPrice() === '₪1,650', await modalPrice());
    await page.evaluate(() => document.querySelector('#modal-content .modal-favorite-btn').click());
    await page.waitForTimeout(200);
    h.check('no second window when everything is chosen', !(await sel()).open, await sel());
    await page.waitForTimeout(2000);
    h.check('product window closes after the add', !(await productModalOpen()));
    let f = await favsOf('ארון אמבטיה מאליבו לבן');
    h.check('saved with the chosen size and the single colour', f.length === 1 && f[0].selectedSize === '100' && f[0].selectedColor === 'לבן' && f[0].quantity === 1, f);
    await page.evaluate(() => openFavoritesPanel());
    const rowPrice = await page.evaluate(() => document.querySelector('.favorite-item .favorite-item-price').textContent.replace(/\s+/g, ' ').trim());
    h.check('favourites row shows the price the customer saw', rowPrice === '₪1,650', rowPrice);
    await page.evaluate(() => closeFavoritesPanel());

    // ---------- two dimensions without own prices: partial choice carries over ----------
    await open('בדיקה שני ממדים');
    await page.waitForTimeout(100);
    await tapIn('#modal-content .color-option', 'X');
    await page.waitForTimeout(350);
    s = await tagState('#modal-content .color-option', 'X');
    h.check('a colour without its own price still looks selected', !!s && s.active && s.bg === 'rgb(26, 26, 26)', s);
    await page.evaluate(() => document.querySelector('#modal-content .modal-favorite-btn').click());
    await page.waitForTimeout(200);
    let st = await sel();
    h.check('second window opens when a size is still missing', st.open, st);
    h.check('the colour chosen earlier is already marked there', st.selected.length === 1 && st.selected[0] === 'X', st);
    h.check('second window shows a price', st.price === '₪500', st);
    await tapIn('#selection-sizes .selection-option', 'A');
    await page.evaluate(() => document.getElementById('btn-add-favorite').click());
    await page.waitForTimeout(2300);
    f = await favsOf('בדיקה שני ממדים');
    h.check('saved with both values', f.length === 1 && f[0].selectedSize === 'A' && f[0].selectedColor === 'X', f);
    h.check('windows are closed afterwards', !(await sel()).open && !(await productModalOpen()));

    // ---------- card heart on a product with single values only ----------
    const single = await page.evaluate(() => {
        const p = products.find((x) => !x.outOfStock && !x.hidden && ((x.sizes || []).length + (x.colors || []).length) > 0 && (x.sizes || []).length <= 1 && (x.colors || []).length <= 1 && !favorites.some((fav) => fav.id === x.id));
        return { name: p.name, size: (p.sizes || [])[0] || null, color: (p.colors || [])[0] || null };
    });
    await heartOnCard(single.name);
    await page.waitForTimeout(150);
    f = await favsOf(single.name);
    h.check('single-value product is added at once with its values', !(await sel()).open && f.length === 1 && f[0].selectedSize === single.size && f[0].selectedColor === single.color, { single, f, sel: await sel() });
    await heartOnCard(single.name);
    await page.waitForTimeout(150);
    h.check('second heart tap on it removes it at once', (await favsOf(single.name)).length === 0 && !(await sel()).open);

    // ---------- card heart on a product already in the list: "already in list" mode ----------
    await heartOnCard('ארון אמבטיה מאליבו לבן');
    await page.waitForTimeout(200);
    st = await sel();
    h.check('heart on a listed product opens the window instead of deleting', st.open && (await favsOf('ארון אמבטיה מאליבו לבן')).length === 1, st);
    h.check('it lists what is already there', st.existing.includes('כבר ברשימה:') && st.existing.includes('מידה: 100'), st);
    h.check('confirm button wording', st.button === 'הוסף מידה/צבע נוסף', st);
    await tapIn('#selection-sizes .selection-option', '60');
    await page.evaluate(() => document.getElementById('btn-add-favorite').click());
    await page.waitForTimeout(300);
    h.check('a second size is added', (await favsOf('ארון אמבטיה מאליבו לבן')).length === 2, await favsOf('ארון אמבטיה מאליבו לבן'));
    await heartOnCard('ארון אמבטיה מאליבו לבן');
    await page.waitForTimeout(200);
    await removeExisting('מידה: 60');
    await page.waitForTimeout(500); // a second removal within 0.4s is ignored on purpose (double tap)
    h.check('removing one entry keeps the window open', (await favsOf('ארון אמבטיה מאליבו לבן')).length === 1 && (await sel()).open, await sel());
    await removeExisting('מידה: 100');
    await page.waitForTimeout(150);
    const heartActive = await page.evaluate(() => { const p = products.find((x) => x.name === 'ארון אמבטיה מאליבו לבן'); return createProductCard(p, isProductInFavorites(p.id), true).querySelector('.favorite-btn').classList.contains('active'); });
    h.check('removing the last entry closes the window and clears the heart', (await favsOf('ארון אמבטיה מאליבו לבן')).length === 0 && !(await sel()).open && !heartActive, { sel: await sel(), heartActive });

    const closeLeft = await page.evaluate(() => getComputedStyle(document.querySelector('.selection-modal-close')).left);
    h.check('selection window close button sits on the left', closeLeft === '10px', closeLeft);

    // ---------- Review Focus 2: quotes and apostrophes in option values ----------
    const getText = await h.captureWhatsApp(page);
    await h.captureInquiries(page);
    await open('בדיקה מירכאות');
    await page.waitForTimeout(100);
    await tapIn('#modal-content .size-option', '90 ס"מ');
    await tapIn('#modal-content .color-option', "עץ מלא בוצ'ר");
    h.check('quotes: price follows the chosen size', await modalPrice() === '₪900', await modalPrice());
    await page.evaluate(() => document.querySelector('#modal-content .modal-favorite-btn').click());
    await page.waitForTimeout(2300);
    f = await favsOf('בדיקה מירכאות');
    h.check('quotes: values are saved unchanged', f.length === 1 && f[0].selectedSize === '90 ס"מ' && f[0].selectedColor === "עץ מלא בוצ'ר", f);
    await page.evaluate(() => sendToWhatsApp());
    const msg = await getText();
    h.check('quotes: values reach the WhatsApp text unchanged', !!msg && msg.includes('מידה: 90 ס"מ') && msg.includes("עץ מלא בוצ'ר"), msg);
    // the same values must also survive the selection window (card heart path)
    await page.evaluate(() => removeAllFavoritesOf('fx-quotes'));
    await heartOnCard('בדיקה מירכאות');
    await page.waitForTimeout(200);
    await tapIn('#selection-sizes .selection-option', '120 ס"מ');
    await tapIn('#selection-colors .selection-option', "עץ מלא בוצ'ר");
    h.check('quotes: selection window price', (await sel()).price === '₪1,200', await sel());
    await page.evaluate(() => document.getElementById('btn-add-favorite').click());
    await page.waitForTimeout(300);
    f = await favsOf('בדיקה מירכאות');
    h.check('quotes: selection window saves values unchanged', f.length === 1 && f[0].selectedSize === '120 ס"מ' && f[0].selectedColor === "עץ מלא בוצ'ר", f);

    // ---------- Review Focus 4: catalogue updates while the selection window is open ----------
    await heartOnCard('בדיקה מידות בלבד');
    await page.waitForTimeout(200);
    await page.evaluate(() => applyProductsData('onSnapshot'));
    await tapIn('#selection-sizes .selection-option', 'M');
    await page.evaluate(() => document.getElementById('btn-add-favorite').click());
    await page.waitForTimeout(300);
    f = await favsOf('בדיקה מידות בלבד');
    h.check('background update: the chosen size is still saved', f.length === 1 && f[0].selectedSize === 'M', f);
    h.check('no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
});
