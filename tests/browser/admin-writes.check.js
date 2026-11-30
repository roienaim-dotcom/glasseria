// The admin panel must write EXACTLY what it wrote before the redesign. This check walks one
// fixed round of real work in the panel (settings, categories, a product edited and a product
// added, bulk updates, inquiries, deletions, log clean-up, a CSV import, an image upload) on
// the local stand-in for Firebase, and compares every write, upload and message with the
// record kept in _admin-writes.expected.json. The record was made from the panel as it was
// BEFORE the redesign (the live site's code), and says so inside. It changes only when the
// panel's behaviour is meant to change, and a recording run always ends as a failure so it can
// never pass for a check:
//   GLASSERIA_SITE=<the version to record from> ADMIN_WRITES_RECORD=1 node tests/browser/admin-writes.check.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const h = require('./_harness');

const EXPECTED = path.join(__dirname, '_admin-writes.expected.json');
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CSV = 'שם_מוצר,"מק""ט",מחיר,קטגוריה,תת_קטגוריה\nמוצר מיובא א,IMP-1,120,ייבוא,\nמוצר מיובא ב,IMP-2,340,ייבוא,\n';

(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const dialogs = [];
    let out = null;
    try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'he-IL' });
        await h.useAdminMock(context, { data: require('./_admin-data').build() });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
        page.on('dialog', (d) => { dialogs.push(d.type() + ': ' + d.message().replace(/\s+/g, ' ').slice(0, 160)); d.accept().catch(() => {}); });
        await page.goto(h.SITE + 'admin/', { waitUntil: 'load' });
        await page.waitForFunction(() => document.getElementById('admin-panel').style.display === 'block', null, { timeout: 15000 });
        await page.waitForFunction(() => document.querySelectorAll('#products-tbody tr').length > 0, null, { timeout: 15000 });
        const go = (section) => page.evaluate((s) => document.querySelector('.admin-nav button[data-section="' + s + '"]').click(), section);
        const wait = (ms = 250) => page.waitForTimeout(ms);
        const fill = (id, value) => page.evaluate(([i, v]) => { const el = document.getElementById(i); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, [id, value]);
        const tick = (id, on) => page.evaluate(([i, v]) => { const el = document.getElementById(i); if (el.checked !== v) el.click(); }, [id, on]);
        const mark = (label) => page.evaluate((l) => window.__fb.writes.push({ op: '--- ' + l + ' ---', collection: '', id: '', data: null }), label);

        // 1. site settings
        await mark('settings');
        await go('settings'); await wait(400);
        await fill('settings-hero-title', 'כותרת חדשה');
        await fill('settings-hero-subtitle', 'משפט חדש');
        await tick('settings-banner-visible', true);
        await fill('settings-banner-text', 'מבצע חורף');
        await fill('settings-contact-phone', '052-0000000');
        await fill('settings-contact-hours', "א'-ה' 9:00-18:00");
        await page.evaluate(() => document.getElementById('settings-save-btn').click()); await wait(400);

        // 2. categories: add (with a picture), edit
        await mark('category add');
        await go('categories'); await wait();
        await page.evaluate(() => openCategoryModal());
        await fill('category-name', 'קטגוריה חדשה'); await fill('category-order', '7');
        await page.setInputFiles('#category-image', { name: 'picture.png', mimeType: 'image/png', buffer: PNG_1PX }); await wait(600);
        await page.evaluate(() => document.querySelector('#category-modal .modal-footer .btn-primary').click()); await wait(900);
        await mark('category edit');
        await page.evaluate(() => editCategory('cat-taps'));
        await fill('category-name', 'ברזים ואביזרים');
        await page.evaluate(() => document.querySelector('#category-modal .modal-footer .btn-primary').click()); await wait(500);

        // 3. subcategory: add
        await mark('subcategory add');
        await go('subcategories'); await wait();
        await page.evaluate(() => openSubcategoryModal());
        await fill('subcategory-category', 'cat-cabinets'); await fill('subcategory-name', 'ארונות תלויים'); await fill('subcategory-order', '2');
        await page.evaluate(() => document.querySelector('#subcategory-modal .modal-footer .btn-primary').click()); await wait(500);

        // 4. product: edit an existing one (price, sale, hidden, a custom size, a price for a size)
        await mark('product edit');
        await go('products'); await wait();
        await page.evaluate(() => editProduct('p-corner')); await wait(300);
        await fill('product-price', '900'); await fill('product-sale-price', '800');
        await tick('product-hidden', true);
        await fill('custom-size-input', '96-99'); await page.evaluate(() => addCustomSize()); await wait(200);
        await page.evaluate(() => removeProductImage(1)); await wait(200); // the second picture is taken off the product
        await page.evaluate(() => { const first = document.querySelector('#sizes-prices-table input, #variant-prices-table input'); if (first) { first.value = '920'; first.dispatchEvent(new Event('input', { bubbles: true })); first.dispatchEvent(new Event('change', { bubbles: true })); } });
        await page.evaluate(() => document.getElementById('save-product-btn').click()); await wait(800);

        // 5. product: add a new one (sizes with prices, colours, a picture)
        await mark('product add');
        await page.evaluate(() => openProductModal()); await wait(300);
        await fill('product-name', 'מוצר חדש לבדיקה'); await fill('product-sku', 'NEW-1'); await fill('product-price', '500');
        await fill('product-category', 'cat-showers'); await wait(150); await fill('product-subcategory', 'sub-front');
        await fill('product-type', 'דגם חדש'); await fill('product-description', 'שורה ראשונה\nשורה שנייה');
        await page.evaluate(() => { document.querySelector('input[name="sizes"][value="60"]').click(); document.querySelector('input[name="sizes"][value="80"]').click(); document.querySelector('input[name="colors"][value="לבן"]').click(); document.querySelector('input[name="colors"][value="שחור"]').click(); });
        await fill('product-colors-label', 'זכוכית'); await wait(200);
        await page.evaluate(() => { const inputs = document.querySelectorAll('#variant-prices-table input, #sizes-prices-table input, #colors-prices-table input'); if (inputs[0]) { inputs[0].value = '550'; inputs[0].dispatchEvent(new Event('input', { bubbles: true })); inputs[0].dispatchEvent(new Event('change', { bubbles: true })); } });
        await tick('product-out-of-stock', true);
        await page.setInputFiles('#product-images', [{ name: 'a.png', mimeType: 'image/png', buffer: PNG_1PX }, { name: 'b.png', mimeType: 'image/png', buffer: PNG_1PX }]); await wait(700);
        await page.evaluate(() => document.getElementById('save-product-btn').click()); await wait(1500);

        // 6. bulk: category for two products, then prices for two products
        await mark('bulk category');
        await page.evaluate(() => { document.querySelector('.product-checkbox[data-id="p-malibu"]').click(); document.querySelector('.product-checkbox[data-id="p-lotus"]').click(); });
        await fill('bulk-category', 'cat-showers'); await wait(150); await fill('bulk-subcategory', 'sub-corner');
        await page.click('[onclick="bulkUpdateProducts()"]'); await wait(600); // a real click: the button must be on screen and not covered
        await mark('bulk prices');
        await page.evaluate(() => { document.querySelector('.product-checkbox[data-id="p-life"]').click(); document.querySelector('.product-checkbox[data-id="p-nocat"]').click(); });
        await fill('bulk-price-mode', 'percent'); await fill('bulk-price-value', '10'); await tick('bulk-price-round', true);
        await page.click('[onclick="bulkUpdatePrices()"]'); await wait(600);

        // 7. order of the products as it is on screen
        await mark('products order');
        await page.evaluate(() => updateProductsOrder()); await wait(500);

        // 8. inquiries: status, internal note, delete
        await mark('inquiries');
        await go('inquiries'); await wait(500);
        await page.evaluate(() => updateInquiryStatus('inq-new-wa', 'handled')); await wait(300);
        await fill('inq-note-inq-new-form', 'לחזור מחר בבוקר');
        await page.evaluate(() => saveInquiryNote('inq-new-form', document.getElementById('inq-note-inq-new-form').parentElement.querySelector('button'))); await wait(300);
        await page.evaluate(() => deleteInquiry('inq-old')); await wait(200);
        await page.evaluate(() => document.getElementById('confirm-delete-btn').click()); await wait(400);

        // 9. deletions: a product, a subcategory, a category that still has products
        await mark('deletions');
        await page.evaluate(() => deleteProduct('p-nocat')); await wait(200);
        await page.evaluate(() => document.getElementById('confirm-delete-btn').click()); await wait(500);
        await page.evaluate(() => deleteSubcategory('sub-kitchen')); await wait(200);
        await page.evaluate(() => { const b = document.getElementById('confirm-delete-btn'); if (document.getElementById('delete-modal').classList.contains('active')) b.click(); }); await wait(500);
        await page.evaluate(() => deleteCategory('cat-cabinets')); await wait(200);
        await page.evaluate(() => { const b = document.getElementById('confirm-delete-btn'); if (document.getElementById('delete-modal').classList.contains('active')) b.click(); }); await wait(500);

        // 9b. deletions that go through: the empty subcategory and the empty category (with its picture) added above
        await mark('deletions that go through');
        await go('subcategories'); await wait();
        await page.evaluate(() => deleteSubcategory(subcategories.find((x) => x.name === 'ארונות תלויים').id)); await wait(200);
        await page.evaluate(() => document.getElementById('confirm-delete-btn').click()); await wait(500);
        await go('categories'); await wait();
        await page.evaluate(() => deleteCategory(categories.find((x) => x.name === 'קטגוריה חדשה').id)); await wait(200);
        await page.evaluate(() => document.getElementById('confirm-delete-btn').click()); await wait(600);

        // 10. logs: clean the old ones
        await mark('logs clean');
        await go('logs'); await wait(300);
        await page.evaluate(() => clearOldLogs()); await wait(700);

        // 11. CSV import of two products into a new category
        await mark('csv import');
        await go('csv-import'); await wait(200);
        await page.setInputFiles('#csv-file-input', { name: 'products.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV, 'utf8') }); await wait(700);
        await fill('csv-import-category', '__new__'); await wait(150); await fill('csv-import-new-category', 'קטגוריה מיובאת');
        await page.evaluate(() => csvToggleSelectAll(true)); await wait(200);
        await page.evaluate(() => document.getElementById('csv-import-btn').click()); await wait(1500);

        // 12. backup and price list (downloads only; nothing may be written)
        await mark('exports');
        await page.evaluate(() => { const real = URL.createObjectURL; window.__downloads = 0; URL.createObjectURL = function (b) { window.__downloads++; return real.call(URL, b); }; exportBackup(); exportPriceList(); }); await wait(300);

        out = await page.evaluate(() => ({ writes: window.__fb.writes, uploads: window.__fb.uploads, deletedFiles: window.__fb.deletedFiles.map((u) => decodeURIComponent(String(u)).replace(/\d{10,}/g, '<time>')), downloads: window.__downloads }));
        out.dialogs = dialogs;
        out.pageErrors = errors;
        await context.close();
    } catch (e) {
        h.check('the round of work in the panel ran to its end', false, String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
    } finally {
        await browser.close();
    }
    if (out) {
        const text = JSON.stringify(out, null, 1);
        if (process.env.ADMIN_WRITES_RECORD === '1') {
            const record = Object.assign({ recordedFrom: process.env.ADMIN_WRITES_SOURCE || h.SITE, recordedOn: new Date().toISOString().slice(0, 10) }, out);
            fs.writeFileSync(EXPECTED, JSON.stringify(record, null, 1) + '\n');
            console.log('recorded ' + out.writes.length + ' writes, ' + out.uploads.length + ' uploads, ' + out.deletedFiles.length + ' deleted files, ' + out.dialogs.length + ' messages -> ' + path.basename(EXPECTED));
            console.log('a recording is not a check: run again without ADMIN_WRITES_RECORD');
            process.exit(3);
        }
        const expected = fs.existsSync(EXPECTED) ? JSON.parse(fs.readFileSync(EXPECTED, 'utf8')) : null;
        h.check('a record of the panel before the redesign exists', !!expected);
        if (expected) {
            h.check('no page errors during the round of work', out.pageErrors.length === 0, out.pageErrors);
            h.check('the same number of writes as before the redesign (' + expected.writes.length + ')', out.writes.length === expected.writes.length, out.writes.length);
            const firstDiff = out.writes.findIndex((w, i) => JSON.stringify(w) !== JSON.stringify(expected.writes[i]));
            h.check('every write is the same as before the redesign, in the same order', firstDiff === -1 && out.writes.length === expected.writes.length, firstDiff === -1 ? null : { at: firstDiff, now: out.writes[firstDiff], before: expected.writes[firstDiff] });
            h.check('the same uploads of pictures', JSON.stringify(out.uploads) === JSON.stringify(expected.uploads), out.uploads);
            h.check('the same files deleted from storage, by name (' + expected.deletedFiles.length + '), and at least one was', expected.deletedFiles.length > 0 && JSON.stringify(out.deletedFiles) === JSON.stringify(expected.deletedFiles), out.deletedFiles);
            h.check('the record says which version of the panel it was made from', typeof expected.recordedFrom === 'string' && expected.recordedFrom.length > 0, expected.recordedFrom);
            h.check('the same messages to the owner (confirmations and alerts)', JSON.stringify(out.dialogs) === JSON.stringify(expected.dialogs), out.dialogs);
            h.check('backup and price list are downloaded (two files) and write nothing', out.downloads === expected.downloads && out.downloads === 2, out.downloads);
        }
    }
    h.finish();
})();
