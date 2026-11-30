// Spec items 18 and 17: the lead form behaves like a real form (Enter sends it, 16px
// fields so iOS does not zoom, errors announced, phone number tappable) and a suspected
// robot is saved with a mark instead of being dropped silently.
const h = require('./_harness');

h.run(async (newPage) => {
    const fresh = async (mode) => {
        const page = await newPage();
        await h.openSite(page);
        const getInquiries = await h.captureInquiries(page, mode);
        return { page, getInquiries };
    };
    const openForm = (page) => page.evaluate(() => openLeadModal(false));
    const view = (page) => page.evaluate(() => {
        const err = document.getElementById('lead-error');
        const link = err.querySelector('a');
        return {
            success: getComputedStyle(document.getElementById('lead-success-view')).display !== 'none',
            errorVisible: getComputedStyle(err).display !== 'none',
            errorText: err.textContent.replace(/\s+/g, ' ').trim(),
            errorRole: err.getAttribute('role'),
            errorLink: link ? { href: link.getAttribute('href'), text: link.textContent.trim() } : null
        };
    });

    // ---------- structure and field size ----------
    let { page, getInquiries } = await fresh();
    const structure = await page.evaluate(() => {
        const form = document.getElementById('lead-form');
        const hp = document.getElementById('lead-f7');
        const px = (id) => getComputedStyle(document.getElementById(id)).fontSize;
        return {
            isForm: !!form && form.tagName === 'FORM' && form.noValidate === true,
            fieldsInside: !!form && ['lead-name', 'lead-phone', 'lead-note', 'lead-submit-btn'].every((id) => form.contains(document.getElementById(id))),
            submitType: (document.getElementById('lead-submit-btn') || {}).type,
            sizes: [px('lead-name'), px('lead-phone'), px('lead-note')],
            honeypot: hp ? { name: hp.name, tabindex: hp.getAttribute('tabindex'), hidden: hp.getAttribute('aria-hidden'), autocomplete: hp.getAttribute('autocomplete') } : null,
            oldHoneypot: !!document.getElementById('lead-company')
        };
    });
    h.check('the fields sit inside a real form', structure.isForm && structure.fieldsInside && structure.submitType === 'submit', structure);
    h.check('fields are 16px (no zoom on iPhone)', structure.sizes.every((s) => s === '16px'), structure.sizes);
    h.check('hidden robot trap field', !!structure.honeypot && structure.honeypot.name === 'f7' && structure.honeypot.tabindex === '-1' && structure.honeypot.hidden === 'true' && structure.honeypot.autocomplete === 'off' && !structure.oldHoneypot, structure);

    // ---------- a normal person: Enter in the phone field sends ----------
    await openForm(page);
    await page.waitForTimeout(2500);
    await page.fill('#lead-name', 'בדיקה');
    await page.fill('#lead-phone', '050-1234567');
    await page.press('#lead-phone', 'Enter');
    await page.waitForTimeout(400);
    let inq = await getInquiries();
    let doc = inq[0] || {};
    h.check('Enter in the phone field sends exactly one inquiry', inq.length === 1 && (await view(page)).success, { count: inq.length, view: await view(page) });
    h.check('inquiry keys are all allowed', Object.keys(doc).every((k) => h.ALLOWED_INQUIRY_KEYS.includes(k)), Object.keys(doc));
    h.check('normal inquiry: form source, no note', doc.source === 'form' && doc.customerName === 'בדיקה' && doc.customerPhone === '0501234567' && !('customerNote' in doc), doc);
    h.check('no page errors', h.pageErrors(page).length === 0, h.pageErrors(page));
    await page.close();

    // ---------- trap field filled: saved, but marked ----------
    ({ page, getInquiries } = await fresh());
    await openForm(page);
    await page.waitForTimeout(2500);
    await page.fill('#lead-name', 'רובוט');
    await page.fill('#lead-phone', '0501234567');
    await page.evaluate(() => { document.getElementById('lead-f7').value = 'http://spam.example'; });
    await page.click('#lead-submit-btn');
    await page.waitForTimeout(400);
    inq = await getInquiries();
    doc = inq[0] || {};
    h.check('trap field filled: still saved, marked as suspected robot', inq.length === 1 && doc.customerNote === '[חשוד כרובוט]' && (await view(page)).success, doc);
    h.check('trap field filled: keys are all allowed', Object.keys(doc).every((k) => h.ALLOWED_INQUIRY_KEYS.includes(k)), Object.keys(doc));
    await page.close();

    // ---------- sent too fast: saved, marked, the note is kept ----------
    ({ page, getInquiries } = await fresh());
    await page.evaluate(() => {
        openLeadModal(false);
        document.getElementById('lead-name').value = 'מהיר';
        document.getElementById('lead-phone').value = '0501234567';
        document.getElementById('lead-note').value = 'שלום';
    });
    await page.waitForTimeout(500);
    await page.click('#lead-submit-btn');
    await page.waitForTimeout(400);
    inq = await getInquiries();
    doc = inq[0] || {};
    h.check('sent within half a second: saved with the mark before the note', inq.length === 1 && doc.customerNote === '[חשוד כרובוט] שלום', doc);
    await page.close();

    // ---------- closing and reopening the form does not restart the clock ----------
    // (a real person who closed the form by mistake and came back must not be marked)
    ({ page, getInquiries } = await fresh());
    await openForm(page);
    await page.waitForTimeout(2500);
    await page.evaluate(() => { closeLeadModal(); openLeadModal(false); });
    // The form moves the cursor to the name field 50ms after it opens. Typing by a script
    // inside that moment lands in the wrong field (a person cannot type that fast), so wait.
    await page.waitForTimeout(150);
    await page.fill('#lead-name', 'שוב');
    await page.fill('#lead-phone', '0501234567');
    await page.fill('#lead-note', 'הערה');
    await page.click('#lead-submit-btn');
    await page.waitForTimeout(400);
    inq = await getInquiries();
    doc = inq[0] || {};
    h.check('reopening the form keeps the time already spent (not marked)', inq.length === 1 && doc.customerNote === 'הערה', doc);
    // after a successful send the clock starts again for the next inquiry
    await page.evaluate(() => {
        closeLeadModal();
        openLeadModal(false);
        document.getElementById('lead-name').value = 'מיד';
        document.getElementById('lead-phone').value = '0501234567';
    });
    await page.waitForTimeout(300);
    await page.click('#lead-submit-btn');
    await page.waitForTimeout(400);
    inq = await getInquiries();
    doc = inq[1] || {};
    h.check('after a send the clock starts again (a new instant send is marked)', inq.length === 2 && doc.customerNote === '[חשוד כרובוט]', doc);
    await page.close();

    // ---------- empty name ----------
    ({ page, getInquiries } = await fresh());
    await openForm(page);
    await page.waitForTimeout(300);
    await page.fill('#lead-phone', '0501234567');
    await page.press('#lead-phone', 'Enter');
    await page.waitForTimeout(300);
    let v = await view(page);
    h.check('empty name: message shown and announced, nothing saved', v.errorVisible && v.errorText === 'נא למלא שם' && v.errorRole === 'alert' && (await getInquiries()).length === 0 && !v.success, v);
    h.check('empty name: the page did not reload', await page.evaluate(() => document.getElementById('lead-modal').classList.contains('active')));
    await page.close();

    // ---------- saving fails: phone number is a tappable link ----------
    ({ page, getInquiries } = await fresh('reject'));
    await openForm(page);
    await page.waitForTimeout(2500);
    await page.fill('#lead-name', 'בדיקה');
    await page.fill('#lead-phone', '0501234567');
    await page.click('#lead-submit-btn');
    await page.waitForTimeout(500);
    v = await view(page);
    const phone = await page.evaluate(() => ({ number: contactPhone, href: telHref(contactPhone) }));
    h.check('save failed: error is shown', v.errorVisible && !v.success && v.errorText.includes('לא הצלחנו לשמור את הפנייה'), v);
    h.check('save failed: phone number can be tapped to call', !!v.errorLink && /^tel:/.test(v.errorLink.href) && v.errorLink.href === phone.href && v.errorLink.text === phone.number, { v, phone });
    const btn = await page.evaluate(() => { const b = document.getElementById('lead-submit-btn'); return { disabled: b.disabled, text: b.textContent.trim() }; });
    h.check('save failed: the send button is usable again', !btn.disabled && btn.text === 'שלחו לי', btn);
    h.check('no page errors after a failed save', h.pageErrors(page).length === 0, h.pageErrors(page));
});
