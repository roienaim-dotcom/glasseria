// Glasseria catalogue rules — prices, selections, favourites identity, description
// cleanup and suspect-lead marking. Pure functions, no DOM.
// Browser: window.CatalogLogic. Node: module.exports (for tests).
(function (root) {
    'use strict';

    var PRICE_LIST_HEADING = 'מחירון לפי מידה';
    var SUSPECT_MARK = '[חשוד כרובוט]';
    var NOTE_MAX = 2000;
    var SUSPECT_MIN_MS = 2000;

    // A real discount: a positive base price strictly above a positive sale price
    function hasActiveSale(product) {
        if (product.hidePrice) return false;
        var sale = Number(product.salePrice);
        var base = Number(product.price);
        return product.salePrice != null && product.salePrice !== '' && !isNaN(sale) && sale > 0
            && base > 0 && sale < base;
    }

    function basePrice(product) {
        return hasActiveSale(product) ? Number(product.salePrice) : (Number(product.price) || 0);
    }

    function list(value) {
        return Array.isArray(value) ? value : [];
    }

    // The price an option (size / colour / combination) carries by itself, or null when
    // it has none: an empty, zero or invalid value is "no price of its own".
    // During a sale the sale price replaces the regular price, so an option that costs
    // exactly the regular price costs the sale price; any other option keeps its price.
    function ownPrice(product, raw) {
        var price = Number(raw);
        if (!(price > 0)) return null;
        if (hasActiveSale(product) && price === Number(product.price)) return Number(product.salePrice);
        return price;
    }

    // Price of ONE concrete choice. size/color are null for a dimension the product
    // lacks (or when nothing is chosen). Priority: (1) with variantPrices - the entry
    // matching both, otherwise base; (2) without - the size price, else the colour
    // price, else base.
    function resolveExactPrice(product, size, color) {
        var variants = list(product.variantPrices);
        var i, own;
        if (variants.length > 0) {
            if (size && color) {
                for (i = 0; i < variants.length; i++) {
                    if (variants[i].size === size && variants[i].color === color) {
                        own = ownPrice(product, variants[i].price);
                        if (own !== null) return own;
                    }
                }
            }
            return basePrice(product);
        }
        var sizesPrices = list(product.sizesPrices);
        if (size) {
            for (i = 0; i < sizesPrices.length; i++) {
                if (sizesPrices[i].size === size) {
                    own = ownPrice(product, sizesPrices[i].price);
                    if (own !== null) return own;
                }
            }
        }
        var colorsPrices = list(product.colorsPrices);
        if (color) {
            for (i = 0; i < colorsPrices.length; i++) {
                if (colorsPrices[i].color === color) {
                    own = ownPrice(product, colorsPrices[i].price);
                    if (own !== null) return own;
                }
            }
        }
        return basePrice(product);
    }

    // Every price still reachable from a (possibly partial) selection: ascending, unique.
    // While a real choice is still open, an active sale price is on offer too (it is the
    // price shown on the card), so the card and the list can never disagree.
    function getReachablePrices(product, size, color) {
        var allSizes = list(product.sizes);
        var allColors = list(product.colors);
        var sizes = size ? [size] : (allSizes.length ? allSizes : [null]);
        var colors = color ? [color] : (allColors.length ? allColors : [null]);
        var seen = {};
        var out = [];
        function add(price) {
            if (!seen[price]) { seen[price] = true; out.push(price); }
        }
        sizes.forEach(function (s) {
            colors.forEach(function (c) {
                add(resolveExactPrice(product, s, c));
            });
        });
        var choiceOpen = (!size && allSizes.length > 1) || (!color && allColors.length > 1);
        if (choiceOpen && hasActiveSale(product)) add(Number(product.salePrice));
        return out.sort(function (a, b) { return a - b; });
    }

    // { price, isFrom }: the cheapest reachable price, and whether more than one is possible
    function getPriceInfo(product, size, color) {
        if (product.hidePrice) return { price: null, isFrom: false };
        var reachable = getReachablePrices(product, size || null, color || null);
        return { price: reachable[0], isFrom: reachable.length > 1 };
    }

    // A dimension with exactly one value needs no choice
    function getAutoSelection(product) {
        var sizes = list(product.sizes);
        var colors = list(product.colors);
        return {
            size: sizes.length === 1 ? sizes[0] : null,
            color: colors.length === 1 ? colors[0] : null
        };
    }

    function isSelectionComplete(product, size, color) {
        if (list(product.sizes).length > 0 && !size) return false;
        if (list(product.colors).length > 0 && !color) return false;
        return true;
    }

    // Identity of a favourites row: product + size + colour
    function favoriteKey(fav) {
        return fav.id + '|' + (fav.selectedSize || '') + '|' + (fav.selectedColor || '');
    }

    // Drops the merge-tool leftover: everything from the last line that starts with
    // "מחירון לפי מידה" to the end
    function cleanDescription(text) {
        if (!text) return '';
        var lines = String(text).split('\n');
        var cut = -1;
        for (var i = lines.length - 1; i >= 0; i--) {
            if (lines[i].trim().indexOf(PRICE_LIST_HEADING) === 0) { cut = i; break; }
        }
        if (cut !== -1) lines = lines.slice(0, cut);
        return lines.join('\n').replace(/\s+$/, '');
    }

    // The "type" line under a product name. In most of the catalogue it simply repeats the
    // SKU; then it is not shown (the SKU is already on its own line). Capital letters and
    // spaces are not a difference.
    function showsType(product) {
        if (!product) return false;
        var squash = function (value) { return String(value == null ? '' : value).replace(/\s+/g, '').toLowerCase(); };
        var type = squash(product.type);
        return type !== '' && type !== squash(product.sku);
    }

    // The big headline of the home page. The logo in the top bar already says the shop's
    // name, so a headline that only repeats it (in any spelling below) is not shown; anything
    // else the owner writes in the admin panel is.
    // Longest spelling first, so a shorter one never leaves a tail of a longer one behind.
    var SHOP_NAMES = ['גלאסרייה', 'glasseria', 'גלאסריה', 'גלסרייה', 'גלסריה'];
    function showsHomeHeadline(title) {
        if (typeof title !== 'string') return false;
        // only letters and digits count: spaces, punctuation, quote marks, the (R) sign and
        // invisible direction marks (they arrive with pasted text) are not a headline
        var text = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
        if (text === '') return false;
        for (var i = 0; i < SHOP_NAMES.length; i++) text = text.split(SHOP_NAMES[i]).join('');
        return text !== '';
    }

    // What the browser storage holds can be anything (older site versions, a broken write,
    // another script). Returns a clean list of favourites rows; anything that is not a row
    // is dropped. Old lists of plain product ids are converted to rows.
    function normalizeFavorites(stored) {
        if (!Array.isArray(stored)) return [];
        var out = [];
        stored.forEach(function (entry) {
            if (typeof entry === 'string' && entry) {
                out.push({ id: entry, selectedSize: null, selectedColor: null });
            } else if (entry && typeof entry === 'object' && !Array.isArray(entry) && typeof entry.id === 'string' && entry.id) {
                out.push(entry);
            }
        });
        return out;
    }

    // Completes saved rows and merges identical ones, once the catalogue is known.
    // A dimension with a single value needs no choice, so a row saved without it (by an
    // older version of the site) gets that value; rows that then describe the same
    // product + size + colour become one row with the quantities added up.
    // findProduct(id) returns the product or null. Returns { list, changed }.
    function tidyFavorites(favorites, findProduct) {
        var out = [];
        var position = {};
        var changed = false;
        function quantityOf(row) { return Math.max(1, parseInt(row.quantity, 10) || 1); }
        function copy(row) { var c = {}; for (var k in row) { if (Object.prototype.hasOwnProperty.call(row, k)) c[k] = row[k]; } return c; }
        list(favorites).forEach(function (fav) {
            if (!fav || typeof fav !== 'object') { changed = true; return; } // a broken row is dropped
            var row = fav;
            var product = findProduct(fav.id);
            if (product) {
                var auto = getAutoSelection(product);
                var size = fav.selectedSize || auto.size || null;
                var color = fav.selectedColor || auto.color || null;
                if (size !== (fav.selectedSize || null) || color !== (fav.selectedColor || null)) {
                    row = copy(fav);
                    row.selectedSize = size;
                    row.selectedColor = color;
                    changed = true;
                }
            }
            var key = favoriteKey(row);
            if (position[key] !== undefined) {
                var merged = copy(out[position[key]]);
                merged.quantity = quantityOf(merged) + quantityOf(row);
                out[position[key]] = merged;
                changed = true;
            } else {
                position[key] = out.length;
                out.push(row);
            }
        });
        return { list: out, changed: changed };
    }

    // ----- search by product name or SKU -----
    // Quote marks of every kind are dropped before comparing: the catalogue mixes ' and "
    // with the Hebrew geresh / gershayim, and people type either one, or none.
    var QUOTE_MARKS = /["'`\u00B4\u05F3\u05F4\u2018\u2019\u201C\u201D]/g;
    var DASHES = '\\-\u2013\u2014\u05BE';
    // A code typed without its spaces / dashes is matched against the SKU only from this
    // length up, so a short number ("80") never matches across the dashes of a SKU.
    var MIN_CODE_LENGTH = 4;

    function lower(value) {
        return String(value == null ? '' : value).toLowerCase().replace(QUOTE_MARKS, '');
    }

    // Spaces and dashes removed: "PR-407", "pr 407" and "PR407" are the same SKU
    function compact(value) {
        return lower(value).replace(new RegExp('[\\s' + DASHES + ']+', 'g'), '');
    }

    // The typed text as separate words. Punctuation next to a word is not part of it, and
    // the label that the card prints before a SKU ("מק"ט") is not a search word.
    function searchWords(text) {
        return text
            .replace(new RegExp('[,;:!?()' + DASHES + ']+', 'g'), ' ')
            .split(/\s+/)
            .map(function (word) { return word.replace(/^\.+|\.+$/g, ''); })
            .filter(function (word) { return word !== '' && word !== 'מקט'; });
    }

    // True when every typed word appears in the name or in the SKU (any order, any letter
    // case), or when the typed text - ignoring spaces and dashes - is part of the SKU.
    function matchesSearch(product, query) {
        var text = lower(query).trim();
        if (!text) return false;
        var name = lower(product.name);
        var sku = lower(product.sku);
        var skuCompact = compact(product.sku);
        var textCompact = compact(text);
        if (textCompact.length >= MIN_CODE_LENGTH && skuCompact.indexOf(textCompact) !== -1) return true;
        var words = searchWords(text);
        if (words.length === 0) return false;
        for (var i = 0; i < words.length; i++) {
            var word = words[i];
            var found = name.indexOf(word) !== -1 || sku.indexOf(word) !== -1 ||
                (word.length >= MIN_CODE_LENGTH && skuCompact.indexOf(word) !== -1);
            if (!found) return false;
        }
        return true;
    }

    // A phone number as typed -> local digits ("0521234567"), or null when it is not one.
    // Accepts +972 / 00972 / 972 prefixes, with or without the extra zero after them.
    // Anything except digits and the usual separators (words, an extension) is refused, so
    // extra digits are never glued onto the number. Lengths follow the Israeli plan:
    // 05x and 07x numbers have ten digits, 02 / 03 / 04 / 08 / 09 numbers have nine.
    function normalizePhone(raw) {
        var text = String(raw == null ? '' : raw);
        if (/[^\d\s+\-().]/.test(text)) return null;
        var digits = text.replace(/\D/g, '');
        if (digits.indexOf('00972') === 0) digits = digits.slice(2);
        if (digits.indexOf('972') === 0) digits = '0' + digits.slice(3).replace(/^0/, '');
        if (/^0[57]\d{8}$/.test(digits)) return digits;
        if (/^0[23489]\d{7}$/.test(digits)) return digits;
        return null;
    }

    function isSuspectLead(honeypotValue, msSinceOpen) {
        return String(honeypotValue || '').trim() !== '' || msSinceOpen < SUSPECT_MIN_MS;
    }

    function markSuspectNote(note, suspect) {
        var text = String(note || '');
        if (suspect) text = (SUSPECT_MARK + ' ' + text).trim();
        return text.slice(0, NOTE_MAX);
    }

    var api = {
        hasActiveSale: hasActiveSale,
        resolveExactPrice: resolveExactPrice,
        getReachablePrices: getReachablePrices,
        getPriceInfo: getPriceInfo,
        getAutoSelection: getAutoSelection,
        isSelectionComplete: isSelectionComplete,
        favoriteKey: favoriteKey,
        cleanDescription: cleanDescription,
        showsType: showsType,
        showsHomeHeadline: showsHomeHeadline,
        normalizeFavorites: normalizeFavorites,
        tidyFavorites: tidyFavorites,
        matchesSearch: matchesSearch,
        normalizePhone: normalizePhone,
        isSuspectLead: isSuspectLead,
        markSuspectNote: markSuspectNote
    };

    root.CatalogLogic = api;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})(typeof window !== 'undefined' ? window : this);
