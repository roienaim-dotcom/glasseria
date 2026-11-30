const assert = require('assert');
const L = require('./catalog-logic.js');

let passed = 0, failed = 0;
function eq(name, actual, expected) {
    try {
        assert.deepStrictEqual(actual, expected);
        passed++; console.log('  ✓ ' + name);
    } catch (e) {
        failed++; console.error('  ✗ ' + name + ' -> got ' + JSON.stringify(actual) + ', expected ' + JSON.stringify(expected));
    }
}

const steel = { price: 2300, colors: ['נירוסטה מוברשת', 'גרפיט מוברש', 'רוז גולד', 'זהב מוברש'],
    colorsPrices: [{ color: 'נירוסטה מוברשת', price: 1140 }, { color: 'גרפיט מוברש', price: 1240 }, { color: 'רוז גולד', price: 1240 }, { color: 'זהב מוברש', price: 1240 }] };
const malibu = { price: 1250, sizes: ['60', '80', '100'], colors: ['לבן'],
    sizesPrices: [{ size: '60', price: 1250 }, { size: '80', price: 1450 }, { size: '100', price: 1650 }] };
const corner = { price: 850, sizes: ['76-79', '86-89'], colors: ['שקוף'],
    sizesPrices: [{ size: '76-79', price: 750 }, { size: '86-89', price: 750 }],
    variantPrices: [{ size: '76-79', color: 'שקוף', price: 850 }, { size: '86-89', color: 'שקוף', price: 850 }] };
const partial = { price: 200, sizes: ['A', 'B'], colors: ['X', 'Y'],
    variantPrices: [{ size: 'A', color: 'X', price: 100 }, { size: 'A', color: 'Y', price: 120 }, { size: 'B', color: 'X', price: 150 }] };
const gap = { price: 450, sizes: ['60', '80'], sizesPrices: [{ size: '60', price: 500 }] };
const plain = { price: 380 };
const hidden = { price: 0, hidePrice: true, sizes: ['60'] };
const sale = { price: 1000, salePrice: 800 };

// ----- getPriceInfo -----
eq('steel, nothing chosen', L.getPriceInfo(steel, null, null), { price: 1140, isFrom: true });
eq('steel, colour chosen', L.getPriceInfo(steel, null, 'נירוסטה מוברשת'), { price: 1140, isFrom: false });
eq('malibu, nothing chosen', L.getPriceInfo(malibu, null, null), { price: 1250, isFrom: true });
eq('malibu, size 100', L.getPriceInfo(malibu, '100', null), { price: 1650, isFrom: false });
eq('corner: variant prices win over size prices', L.getPriceInfo(corner, null, null), { price: 850, isFrom: false });
eq('partial, nothing chosen', L.getPriceInfo(partial, null, null), { price: 100, isFrom: true });
eq('partial, size A', L.getPriceInfo(partial, 'A', null), { price: 100, isFrom: true });
eq('partial, size B (B+Y falls back to base)', L.getPriceInfo(partial, 'B', null), { price: 150, isFrom: true });
eq('partial, A+Y', L.getPriceInfo(partial, 'A', 'Y'), { price: 120, isFrom: false });
eq('partial, B+Y -> base', L.getPriceInfo(partial, 'B', 'Y'), { price: 200, isFrom: false });
eq('gap: a size without its own price uses base', L.getPriceInfo(gap, null, null), { price: 450, isFrom: true });
eq('plain product', L.getPriceInfo(plain, null, null), { price: 380, isFrom: false });
eq('hidden price', L.getPriceInfo(hidden, null, null), { price: null, isFrom: false });
eq('active sale', L.getPriceInfo(sale, null, null), { price: 800, isFrom: false });
eq('stale saved size falls back to base', L.getPriceInfo(malibu, 'לא קיים', null), { price: 1250, isFrom: false });
eq('reachable prices are sorted and unique', L.getReachablePrices(steel, null, null), [1140, 1240]);

// ----- hasActiveSale -----
eq('hasActiveSale true', L.hasActiveSale(sale), true);
eq('hasActiveSale false without salePrice', L.hasActiveSale(plain), false);
eq('hasActiveSale false when sale >= price', L.hasActiveSale({ price: 100, salePrice: 100 }), false);
eq('hasActiveSale false when price hidden', L.hasActiveSale({ price: 100, salePrice: 50, hidePrice: true }), false);

// ----- getAutoSelection / isSelectionComplete -----
eq('auto selection: single colour', L.getAutoSelection(malibu), { size: null, color: 'לבן' });
eq('auto selection: no options', L.getAutoSelection(plain), { size: null, color: null });
eq('complete: both chosen', L.isSelectionComplete(malibu, '100', 'לבן'), true);
eq('complete: size missing', L.isSelectionComplete(malibu, null, 'לבן'), false);
eq('complete: product without options', L.isSelectionComplete(plain, null, null), true);
eq('complete: colours only', L.isSelectionComplete(steel, null, 'רוז גולד'), true);

// ----- favoriteKey -----
eq('key with size and colour', L.favoriteKey({ id: 'p1', selectedSize: '100', selectedColor: 'לבן' }), 'p1|100|לבן');
eq('key with nulls', L.favoriteKey({ id: 'p1', selectedSize: null, selectedColor: null }), 'p1||');
eq('key with missing fields', L.favoriteKey({ id: 'p1' }), 'p1||');

// ----- cleanDescription -----
eq('strips an old price list', L.cleanDescription("2 מגירות + בוצ'ר | כיור מונח מתנה\n\nמחירון לפי מידה:\nמידה -: ₪7,000"), "2 מגירות + בוצ'ר | כיור מונח מתנה");
eq('strips a dangling heading', L.cleanDescription('שורה א\nשורה ב\n\nמחירון לפי מידה'), 'שורה א\nשורה ב');
eq('keeps a normal description', L.cleanDescription('תיאור רגיל\nבשתי שורות'), 'תיאור רגיל\nבשתי שורות');
eq('only the heading -> empty', L.cleanDescription('מחירון לפי מידה'), '');
eq('empty string', L.cleanDescription(''), '');
eq('null', L.cleanDescription(null), '');
eq('undefined', L.cleanDescription(undefined), '');

// ----- isSuspectLead / markSuspectNote -----
eq('not suspect', L.isSuspectLead('', 5000), false);
eq('honeypot filled', L.isSuspectLead('x', 5000), true);
eq('honeypot whitespace only', L.isSuspectLead('  ', 5000), false);
eq('submitted too fast', L.isSuspectLead('', 1999), true);
eq('note untouched', L.markSuspectNote('שלום', false), 'שלום');
eq('note marked', L.markSuspectNote('שלום', true), '[חשוד כרובוט] שלום');
eq('empty note marked', L.markSuspectNote('', true), '[חשוד כרובוט]');
eq('marked note capped at 2000', L.markSuspectNote('א'.repeat(3000), true).length, 2000);
eq('plain note capped at 2000', L.markSuspectNote('א'.repeat(3000), false).length, 2000);

// ----- sale together with size / colour prices (review finding) -----
// The sale price replaces the regular price: an option that costs the regular price costs
// the sale price; an option with a different price keeps it; before a choice is complete
// the sale price is on offer.
const saleSingle = { price: 400, salePrice: 350, colors: ['כרום'], colorsPrices: [{ color: 'כרום', price: 400 }] };
eq('sale: the only colour costs the regular price -> sale price', L.getPriceInfo(saleSingle, null, 'כרום'), { price: 350, isFrom: false });
eq('sale: same product, nothing passed', L.getPriceInfo(saleSingle, null, null), { price: 350, isFrom: false });
const saleMalibu = Object.assign({}, malibu, { salePrice: 1000 });
eq('sale: nothing chosen -> from the sale price', L.getPriceInfo(saleMalibu, null, null), { price: 1000, isFrom: true });
eq('sale: size at the regular price -> sale price', L.getPriceInfo(saleMalibu, '60', 'לבן'), { price: 1000, isFrom: false });
eq('sale: dearer size keeps its own price', L.getPriceInfo(saleMalibu, '100', 'לבן'), { price: 1650, isFrom: false });
const saleSteel = Object.assign({}, steel, { salePrice: 1000 });
eq('sale: no option at the regular price, nothing chosen -> sale price on offer', L.getPriceInfo(saleSteel, null, null), { price: 1000, isFrom: true });
eq('sale: no option at the regular price, colour chosen -> its own price', L.getPriceInfo(saleSteel, null, 'רוז גולד'), { price: 1240, isFrom: false });
const saleVariant = { price: 420, salePrice: 300, sizes: ['62x36x15'], colors: ['לבן'], variantPrices: [{ size: '62x36x15', color: 'לבן', price: 420 }] };
eq('sale: single variant at the regular price -> sale price', L.getPriceInfo(saleVariant, '62x36x15', 'לבן'), { price: 300, isFrom: false });
eq('sale: single variant, nothing passed', L.getPriceInfo(saleVariant, null, null), { price: 300, isFrom: false });
eq('no sale: prices are untouched by the sale rule', L.getPriceInfo(malibu, '60', 'לבן'), { price: 1250, isFrom: false });

// ----- an option with an empty / zero price has no price of its own (review finding) -----
const blankSize = { price: 900, sizes: ['S', 'M'], sizesPrices: [{ size: 'S', price: '' }, { size: 'M', price: 1100 }] };
eq('empty size price falls back to the regular price', L.getPriceInfo(blankSize, 'S', null), { price: 900, isFrom: false });
eq('empty size price: card shows from the regular price, not 0', L.getPriceInfo(blankSize, null, null), { price: 900, isFrom: true });
const zeroColour = { price: 900, colors: ['X', 'Y'], colorsPrices: [{ color: 'X', price: 0 }, { color: 'Y', price: '1100' }] };
eq('zero colour price falls back to the regular price', L.getPriceInfo(zeroColour, null, 'X'), { price: 900, isFrom: false });
eq('numeric string price is read as a number', L.getPriceInfo(zeroColour, null, 'Y'), { price: 1100, isFrom: false });
const blankVariant = { price: 900, sizes: ['S'], colors: ['X', 'Y'], variantPrices: [{ size: 'S', color: 'X', price: null }, { size: 'S', color: 'Y', price: 950 }] };
eq('empty variant price falls back to the regular price', L.getPriceInfo(blankVariant, 'S', 'X'), { price: 900, isFrom: false });

// ----- favourites read from the browser storage (review finding) -----
eq('favourites: a proper list is kept as it is', L.normalizeFavorites([{ id: 'a', selectedSize: '60', selectedColor: null, quantity: 2 }]), [{ id: 'a', selectedSize: '60', selectedColor: null, quantity: 2 }]);
eq('favourites: old list of ids', L.normalizeFavorites(['a', 'b']), [{ id: 'a', selectedSize: null, selectedColor: null }, { id: 'b', selectedSize: null, selectedColor: null }]);
eq('favourites: mixed junk is dropped', L.normalizeFavorites([null, 5, { id: 'a' }, {}, { id: '' }, 'b', [], { id: 7 }]), [{ id: 'a' }, { id: 'b', selectedSize: null, selectedColor: null }]);
eq('favourites: a single object is not a list', L.normalizeFavorites({ id: 'a' }), []);
eq('favourites: a number', L.normalizeFavorites(5), []);
eq('favourites: true', L.normalizeFavorites(true), []);
eq('favourites: null', L.normalizeFavorites(null), []);
eq('favourites: a string', L.normalizeFavorites('abc'), []);

// ----- search by product name or SKU -----
const sInOut = { name: 'מקלחון חזית IN/OUT', sku: 'PR407' };
const sMalibu = { name: 'ארון אמבטיה מאליבו לבן', sku: 'MALIBU' };
const sDash = { name: 'כיור מונח', sku: 'RIVER-SLIM 20' };
eq('search: one word of the name', L.matchesSearch(sMalibu, 'מאליבו'), true);
eq('search: part of a word', L.matchesSearch(sMalibu, 'מאל'), true);
eq('search: two words in any order', L.matchesSearch(sMalibu, 'לבן ארון'), true);
eq('search: a word that is not there', L.matchesSearch(sMalibu, 'ארון שחור'), false);
eq('search: SKU, any letter case', L.matchesSearch(sInOut, 'pr407'), true);
eq('search: SKU typed with a space', L.matchesSearch(sInOut, 'PR 407'), true);
eq('search: SKU typed with a dash', L.matchesSearch(sInOut, 'pr-407'), true);
eq('search: part of the SKU', L.matchesSearch(sInOut, '407'), true);
eq('search: SKU stored with dash and space, typed plain', L.matchesSearch(sDash, 'riverslim20'), true);
eq('search: English part of a name', L.matchesSearch(sInOut, 'in/out'), true);
eq('search: name word plus SKU', L.matchesSearch(sInOut, 'חזית pr407'), true);
eq('search: surrounding spaces are ignored', L.matchesSearch(sMalibu, '  מאליבו  '), true);
eq('search: empty query matches nothing', L.matchesSearch(sMalibu, '   '), false);
eq('search: product without a SKU', L.matchesSearch({ name: 'מראה עגולה' }, 'מראה'), true);
eq('search: product without a name', L.matchesSearch({ sku: 'X1' }, 'x1'), true);

// quote marks: the catalogue mixes ' " with the Hebrew geresh / gershayim, and people type either (or none)
const sButcherA = { name: "ארון עץ מלא בוצ'ר", sku: 'B1' };
const sButcherB = { name: 'ארון עץ מלא בוצ׳ר', sku: 'B2' };
const sCm = { name: 'מראה 60 ס"מ', sku: 'M1' };
eq('search: straight apostrophe finds a name stored with a Hebrew geresh', L.matchesSearch(sButcherB, "בוצ'ר"), true);
eq('search: Hebrew geresh finds a name stored with a straight apostrophe', L.matchesSearch(sButcherA, 'בוצ׳ר'), true);
eq('search: no mark at all finds both', [L.matchesSearch(sButcherA, 'בוצר'), L.matchesSearch(sButcherB, 'בוצר')], [true, true]);
eq('search: Hebrew gershayim finds a name stored with a straight quote', L.matchesSearch(sCm, 'ס״מ'), true);
eq('search: curly quote finds it too', L.matchesSearch(sCm, 'ס”מ'), true);

// short numbers must not match across the dashes of a SKU; real codes still do
const sMarkel = { name: 'ארון אמבטיה מרקל לבן', sku: '87M-1228-060' };
const sK900 = { name: 'כיור מונח', sku: '85P-K900' };
const sPr405 = { name: 'מקלחון פינתי', sku: 'PR405B' };
eq('search: "ארון 80" does not match a SKU where 8 and 0 sit on two sides of a dash', L.matchesSearch(sMarkel, 'ארון 80'), false);
eq('search: "80" alone does not match across a dash either', L.matchesSearch(sMarkel, '80'), false);
eq('search: a short number inside one SKU part still matches', L.matchesSearch(sMarkel, '060'), true);
eq('search: a full code typed without its dash still matches', L.matchesSearch(sK900, 'כיור 85pk900'), true);
eq('search: a full SKU typed without dashes still matches', L.matchesSearch(sMarkel, '87m1228060'), true);
eq('search: "40.5" is not read as 405', L.matchesSearch(sPr405, '40.5'), false);
eq('search: only spaces and dashes are ignored in a SKU, a dot is not', L.matchesSearch(sInOut, 'PR.407'), false);

// punctuation typed next to a word must not hide the product
const sWhite = { name: 'ארון אמבטיה מאליבו לבן', sku: 'MALIBU' };
eq('search: a dash between two words', L.matchesSearch(sWhite, 'ארון - לבן'), true);
eq('search: a comma after a word', L.matchesSearch(sWhite, 'ארון, אמבטיה'), true);
eq('search: a full stop at the end', L.matchesSearch(sWhite, 'ארון אמבטיה.'), true);
eq('search: two words joined by a dash', L.matchesSearch(sWhite, 'ארון-אמבטיה'), true);
eq('search: the label "מק\"ט" typed before the SKU is ignored', L.matchesSearch(sInOut, 'מק"ט 407'), true);
eq('search: the label without its quote mark too', L.matchesSearch(sInOut, 'מקט PR407'), true);
eq('search: the label alone finds nothing', L.matchesSearch(sInOut, 'מק"ט'), false);
eq('search: a lone dash finds nothing', L.matchesSearch(sWhite, '-'), false);
eq('search: a name written with a dash is found by its parts', L.matchesSearch({ name: 'מקלחון פינתי-עגול IN/OUT', sku: 'PR404' }, 'פינתי עגול'), true);

// ----- phone number as typed -> local digits, or null -----
eq('phone: local with dashes', L.normalizePhone('050-123-4567'), '0501234567');
eq('phone: +972 without the zero', L.normalizePhone('+972-52-1234567'), '0521234567');
eq('phone: +972 with the extra zero', L.normalizePhone('+9720521234567'), '0521234567');
eq('phone: 00972 prefix', L.normalizePhone('00972521234567'), '0521234567');
eq('phone: landline', L.normalizePhone('03-1234567'), '031234567');
eq('phone: spaces and brackets', L.normalizePhone('(050) 123 4567'), '0501234567');
eq('phone: too short', L.normalizePhone('05012'), null);
eq('phone: too long', L.normalizePhone('05012345678901'), null);
eq('phone: letters only', L.normalizePhone('abc'), null);
eq('phone: empty', L.normalizePhone(''), null);
eq('phone: mobile with a missing digit', L.normalizePhone('050-123456'), null);
eq('phone: +972 mobile with a missing digit', L.normalizePhone('+972 52 123 456'), null);
eq('phone: 07x number, ten digits', L.normalizePhone('072-1234567'), '0721234567');
eq('phone: 07x number with a missing digit', L.normalizePhone('072-123456'), null);
eq('phone: landline 08', L.normalizePhone('08-9951234'), '089951234');
eq('phone: landline with an extra digit', L.normalizePhone('03-12345678'), null);
eq('phone: long spaced form keeps every digit', L.normalizePhone('00972 (0) 52-123-4567'), '0521234567');
eq('phone: words after the number (an extension) are refused, not glued on', L.normalizePhone('03-1234567 שלוחה 5'), null);
eq('phone: 972 followed by too few digits', L.normalizePhone('97212345678'), null);
eq('phone: a prefix that does not exist', L.normalizePhone('0612345678'), null);
eq('phone: dots as separators', L.normalizePhone('052.123.4567'), '0521234567');
eq('phone: three zeros before 972 is not a number', L.normalizePhone('000972234567'), null);
eq('phone: three zeros before a local number is not a number', L.normalizePhone('00052345678'), null);
eq('phone: +972 with a zero and a missing digit', L.normalizePhone('+972 02345678'), null);
eq('phone: 972 without plus, with the extra zero', L.normalizePhone('9720523456789'), '0523456789');
eq('phone: +972 (0)52 form', L.normalizePhone('+972 (0)52-404-8371'), '0524048371');

// ----- saved favourites are completed (single-value dimension) and merged -----
const catalog = { m: malibu, p: plain, s: steel };
const find = (id) => catalog[id] || null;
eq('favourites tidy: old row without the only colour gets it',
    L.tidyFavorites([{ id: 'm', selectedSize: '100', selectedColor: null, quantity: 1 }], find),
    { list: [{ id: 'm', selectedSize: '100', selectedColor: 'לבן', quantity: 1 }], changed: true });
eq('favourites tidy: the completed row merges into an identical one',
    L.tidyFavorites([{ id: 'm', selectedSize: '100', selectedColor: null, quantity: 1 }, { id: 'm', selectedSize: '100', selectedColor: 'לבן', quantity: 2 }], find),
    { list: [{ id: 'm', selectedSize: '100', selectedColor: 'לבן', quantity: 3 }], changed: true });
eq('favourites tidy: a real choice left open is not touched',
    L.tidyFavorites([{ id: 's', selectedSize: null, selectedColor: null, quantity: 2 }], find),
    { list: [{ id: 's', selectedSize: null, selectedColor: null, quantity: 2 }], changed: false });
eq('favourites tidy: missing quantity counts as 1 when merging',
    L.tidyFavorites([{ id: 'p', selectedSize: null, selectedColor: null }, { id: 'p', selectedSize: null, selectedColor: null }], find),
    { list: [{ id: 'p', selectedSize: null, selectedColor: null, quantity: 2 }], changed: true });
eq('favourites tidy: a broken row is dropped, not a crash', L.tidyFavorites([null, { id: 'p', selectedSize: null, selectedColor: null, quantity: 1 }], find),
    { list: [{ id: 'p', selectedSize: null, selectedColor: null, quantity: 1 }], changed: true });
eq('favourites tidy: unknown product is left as it is',
    L.tidyFavorites([{ id: 'zzz', selectedSize: null, selectedColor: null, quantity: 1 }], find),
    { list: [{ id: 'zzz', selectedSize: null, selectedColor: null, quantity: 1 }], changed: false });

// ---------- the "type" line of a product (spec item 7) ----------
eq('type line: shown when the type says something the SKU does not', L.showsType({ sku: 'MALIBU', type: 'ארון תלוי' }), true);
eq('type line: hidden when the type repeats the SKU', L.showsType({ sku: 'MALIBU', type: 'MALIBU' }), false);
eq('type line: capital letters and spaces do not count as a difference', L.showsType({ sku: 'GL 100-A', type: ' gl100-a ' }), false);
eq('type line: hidden when there is no type', L.showsType({ sku: 'X1', type: '' }), false);
eq('type line: hidden when the type is only spaces', L.showsType({ sku: 'X1', type: '   ' }), false);
eq('type line: shown when there is a type and no SKU', L.showsType({ type: 'פינתי' }), true);
eq('type line: a number type equal to a text SKU is a repeat', L.showsType({ sku: '4410', type: 4410 }), false);
eq('type line: no product is not a crash', L.showsType(null), false);

// ---------- the big headline of the home page ----------
// The logo in the top bar already says the shop's name, so a headline that only repeats it
// is not shown. Anything else the owner writes in the admin panel is shown.
eq('home headline: the shop name alone is not shown again', L.showsHomeHeadline('Glasseria'), false);
eq('home headline: capital letters, spaces and a full stop make no difference', L.showsHomeHeadline('  GLASSERIA. '), false);
eq('home headline: the shop name in Hebrew is not shown again either', [L.showsHomeHeadline('גלאסריה'), L.showsHomeHeadline('גלאסרייה'), L.showsHomeHeadline('גלסריה')], [false, false, false]);
eq('home headline: a real headline is shown', L.showsHomeHeadline('זכוכית. בדיוק במידה.'), true);
eq('home headline: the shop name with more words is shown', L.showsHomeHeadline('Glasseria - קטלוג מוצרים'), true);
eq('home headline: the shop name with marks around it is still only the shop name', [L.showsHomeHeadline('Glasseria®'), L.showsHomeHeadline('(Glasseria)'), L.showsHomeHeadline('“Glasseria”'), L.showsHomeHeadline('״גלאסריה״'), L.showsHomeHeadline('Glasseria\u200f')], [false, false, false, false, false]);
eq('home headline: the shop name in two languages together is still only the shop name', [L.showsHomeHeadline('Glasseria גלאסריה'), L.showsHomeHeadline('גלסרייה | GLASSERIA')], [false, false]);
eq('home headline: a value that is not text shows nothing', [L.showsHomeHeadline(0), L.showsHomeHeadline(false), L.showsHomeHeadline(5), L.showsHomeHeadline({})], [false, false, false, false]);
eq('home headline: nothing written means nothing to show', [L.showsHomeHeadline(''), L.showsHomeHeadline('   '), L.showsHomeHeadline(null), L.showsHomeHeadline(undefined)], [false, false, false, false]);

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
