// ===== Glasseria Catalog App with Dynamic Categories =====
// Updated with Size & Color Selection before adding to favorites

// js/catalog-logic.js must arrive before this file. If it did not (blocked, network error,
// not published), stop here with the usual "could not load" message and its refresh button
// instead of an endless opening screen. Self-contained on purpose: nothing below has run yet.
if (typeof CatalogLogic === 'undefined') {
    const splash = document.getElementById('loading');
    if (splash && splash.parentNode) {
        const box = document.createElement('div');
        box.id = 'loading-error';
        box.style.cssText = 'text-align:center;padding:20px;color:#c62828;font-weight:500;';
        const text = document.createElement('p');
        text.textContent = 'לא הצלחנו לטעון את המוצרים. בדקו את החיבור לאינטרנט ונסו לרענן.';
        const refresh = document.createElement('button');
        refresh.textContent = 'רענן דף';
        refresh.style.cssText = 'margin-top:10px;padding:10px 24px;background:#1a1a1a;color:#fff;border:none;border-radius:8px;cursor:pointer;font-family:inherit;font-size:14px;min-height:44px;';
        refresh.addEventListener('click', () => location.reload());
        box.appendChild(text);
        box.appendChild(refresh);
        splash.parentNode.insertBefore(box, splash.nextSibling);
        splash.style.display = 'none';
    }
    throw new Error('js/catalog-logic.js did not load - the catalogue cannot start');
}

// Safe localStorage/sessionStorage helpers (some in-app browsers block storage)
let _storageBlockedWarned = false;
function _warnStorageBlocked(e) {
    if (_storageBlockedWarned) return;
    _storageBlockedWarned = true;
    if (typeof GlasseriaLogger !== 'undefined') {
        GlasseriaLogger.warn('storage', 'שמירה מקומית נחסמה: ' + (e && e.message ? e.message : e));
    }
}
function safeSetStorage(key, value, session = false) {
    try { (session ? sessionStorage : localStorage).setItem(key, value); } catch(e) { _warnStorageBlocked(e); }
}
function safeGetStorage(key, session = false) {
    try { return (session ? sessionStorage : localStorage).getItem(key); } catch(e) { return null; }
}

// WhatsApp Number
const WHATSAPP_NUMBER = '972524048371';

// Price / selection / favourites rules shared with the Node tests (js/catalog-logic.js)
const hasActiveSale = CatalogLogic.hasActiveSale;

// Contact details shown in the header / footer / mobile nav. The admin settings doc
// (contactPhone / contactHours) overrides these; they are the hardcoded fallbacks.
const CONTACT_PHONE_DEFAULT = '052-404-8371';
let contactPhone = CONTACT_PHONE_DEFAULT;
let contactHours = '';

// Lead form ("נחזור אליכם") state: whether the current open modal should attach the cart
let leadFromCart = false;
// When the lead form was first opened for the current inquiry (0 = not yet). A form sent
// within 2 seconds of that is marked as a suspected robot. Closing and reopening does not
// restart the clock; a successful send does.
let leadOpenedAt = 0;

// State
let categories = [];
let subcategories = [];
let products = [];
// favorites now stores objects: { id, selectedSize, selectedColor }
let favorites = [];
try {
    const storedFavorites = JSON.parse(localStorage.getItem('glasseria_favorites'));
    // Whatever is stored (old list of ids, a broken value) becomes a clean list of rows,
    // so a bad value can never stop the catalogue from loading
    favorites = CatalogLogic.normalizeFavorites(storedFavorites);
    if (storedFavorites != null && JSON.stringify(storedFavorites) !== JSON.stringify(favorites)) {
        localStorage.setItem('glasseria_favorites', JSON.stringify(favorites));
    }
} catch (e) {
    // localStorage blocked in some in-app browsers (Instagram, Facebook WebView)
    favorites = [];
}

let currentView = 'categories'; // 'categories', 'subcategories', 'products'
let currentCategoryId = null;
let currentSubcategoryId = null;

// Lightbox State
let lightboxImages = [];
let lightboxCurrentIndex = 0;

// Selection Modal State
let pendingFavoriteProduct = null;

// Search by product name or SKU: the results are a products view with this "category"
const SEARCH_VIEW = '__search__';
const SEARCH_MIN_CHARS = 2;
const EMPTY_CATEGORY_TEXT = 'אין מוצרים בקטגוריה זו';
let currentSearchQuery = '';
let searchDebounce = null;
let leavingSearchByTyping = false;

// Lazy Rendering State
let renderedCount = 0;
const PRODUCTS_PER_BATCH = 20;
let currentFilteredProducts = [];
let scrollObserver = null;

// DOM Elements
const mainNav = document.getElementById('main-nav');
const mobileNav = document.getElementById('mobile-nav');
const categoriesSection = document.getElementById('categories');
const categoriesGrid = document.getElementById('categories-grid');
const subcategoriesSection = document.getElementById('subcategories');
const subcategoriesGrid = document.getElementById('subcategories-grid');
const subcategoriesTitle = document.getElementById('subcategories-title');
const productsGrid = document.getElementById('products-grid');
const noProducts = document.getElementById('no-products');
const loadingEl = document.getElementById('loading');
const productsCountEl = document.getElementById('products-count');
const currentCategoryTitle = document.getElementById('current-category');
const favoritesBtn = document.getElementById('favorites-btn');
const favoritesPanel = document.getElementById('favorites-panel');
const favoritesList = document.getElementById('favorites-list');
const favoritesEmpty = document.getElementById('favorites-empty');
const favoritesCountEl = document.getElementById('favorites-count');
const closePanel = document.getElementById('close-panel');
const overlay = document.getElementById('overlay');
const btnClear = document.getElementById('btn-clear');
const btnWhatsapp = document.getElementById('btn-whatsapp');
const mobileMenuBtn = document.querySelector('.mobile-menu-btn');
const backToCategories = document.getElementById('back-to-categories');
const productModal = document.getElementById('product-modal');
const modalContent = document.getElementById('modal-content');
const modalClose = document.getElementById('modal-close');

// ===== Initialize =====
document.addEventListener('DOMContentLoaded', () => {
    loadAllData();
    loadSiteSettings();
    setupEventListeners();
    setupWelcomePopup();
    createLightbox();
    createSelectionModal();
    setupHistoryNavigation();
    syncChrome(); // the page opens on the home screen: mark its tab

    // Splash is hidden when the products actually load (showLoading(false) -> hideSplash),
    // with a short minimum display so it doesn't flash on fast cached loads. On slow
    // connections it stays visible with the loading hints instead of exposing an empty
    // grid. Safety cap only - showLoadingError also hides it on failure.
    window._splashShownAt = Date.now();
    setTimeout(hideSplash, 45000);
});

// ===== Site Settings (hero text + announcement banner, managed from admin) =====
function loadSiteSettings() {
    // Apply the hardcoded defaults immediately (also fills the footer WhatsApp link);
    // the settings snapshot below overrides them when/if it arrives
    applyContactSettings({});
    try {
        if (typeof settingsCollection === 'undefined') return;
        settingsCollection.doc(SETTINGS_DOC_ID).onSnapshot((snap) => {
            const s = snap.exists ? snap.data() : {};
            const bannerEl = document.getElementById('site-banner');
            applyHeroSettings(s);
            if (bannerEl) {
                if (s.bannerVisible && s.bannerText) {
                    bannerEl.textContent = s.bannerText;
                    bannerEl.style.display = 'block';
                } else {
                    bannerEl.style.display = 'none';
                }
            }
            applyContactSettings(s);
        }, () => { /* settings are optional - ignore read errors */ });
    } catch (e) { /* never block the site on settings */ }
}

// ===== Opening text of the home page (from the admin settings) =====
// The sentence is always shown. The big headline above it is shown only when the owner wrote
// one that says more than the shop's name - the logo in the top bar already says that. A
// hidden headline stays in the page as its heading for screen readers.
// Values are written only when the admin set them (textContent = no HTML injection).
let heroDefaults = null; // the texts written in index.html, kept for when the owner clears a field
function applyHeroSettings(s) {
    const heroEl = document.querySelector('.hero');
    const titleEl = document.getElementById('hero-title');
    const subEl = document.getElementById('hero-subtitle');
    if (!heroDefaults) heroDefaults = { title: titleEl ? titleEl.textContent : '', subtitle: subEl ? subEl.textContent : '' };
    const title = typeof s.heroTitle === 'string' ? s.heroTitle.trim() : '';
    const subtitle = typeof s.heroSubtitle === 'string' ? s.heroSubtitle.trim() : '';
    // A cleared field goes back to the text of index.html at once (also for a page that is
    // already open), so a deleted headline is not left behind for screen readers
    if (titleEl) titleEl.textContent = title || heroDefaults.title;
    if (subEl) subEl.textContent = subtitle || heroDefaults.subtitle;
    if (heroEl) heroEl.classList.toggle('has-title', CatalogLogic.showsHomeHeadline(title));
}

// ===== Contact details (header pill / footer / mobile nav) =====
function telHref(phone) {
    return 'tel:' + String(phone).replace(/[^\d+]/g, '');
}

function applyContactSettings(s) {
    // Phone is rendered into nav innerHTML later, so keep only phone-safe characters
    const rawPhone = (s && s.contactPhone) ? String(s.contactPhone).replace(/[^\d\-+ ]/g, '').trim() : '';
    contactPhone = rawPhone || CONTACT_PHONE_DEFAULT;
    contactHours = (s && s.contactHours) ? String(s.contactHours) : '';

    const headerPhone = document.getElementById('header-phone');
    const headerPhoneNumber = document.getElementById('header-phone-number');
    if (headerPhone) headerPhone.href = telHref(contactPhone);
    if (headerPhoneNumber) headerPhoneNumber.textContent = contactPhone;

    const footerPhone = document.getElementById('footer-phone');
    const footerPhoneText = document.getElementById('footer-phone-text');
    if (footerPhone) footerPhone.href = telHref(contactPhone);
    if (footerPhoneText) footerPhoneText.textContent = contactPhone;

    const hoursWrap = document.getElementById('footer-hours');
    const hoursText = document.getElementById('footer-hours-text');
    if (hoursWrap && hoursText) {
        if (contactHours) {
            hoursText.textContent = contactHours;
            hoursWrap.style.display = 'inline-flex';
        } else {
            hoursWrap.style.display = 'none';
        }
    }

    // Rows already rendered into the nav are updated in place; future renders use contactPhone
    document.querySelectorAll('.nav-phone').forEach(link => {
        link.href = telHref(contactPhone);
        const num = link.querySelector('.nav-phone-number');
        if (num) num.textContent = contactPhone;
    });

    // Footer WhatsApp opens the chat with a friendly greeting
    const footerWa = document.getElementById('footer-whatsapp');
    if (footerWa) {
        footerWa.href = 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' +
            encodeURIComponent('היי, אשמח לפרטים על המוצרים שלכם');
    }
}

// ===== History Navigation =====
function setupHistoryNavigation() {
    // שמירת המצב ההתחלתי
    history.replaceState({ view: 'categories', categoryId: null, subcategoryId: null }, '', window.location.pathname);
    
    // האזנה ללחיצה על כפתור "קודם" בדפדפן
    window.addEventListener('popstate', (e) => {
        // Leaving the search results because the visitor deleted the text is our own step
        // back: the visitor is still typing, so the field is left alone. Any other Back /
        // Forward takes the cursor out of the field, so the field can follow the screen.
        closeMobileMenu(); // the menu never stays open over a screen that changed behind it
        const stillTyping = leavingSearchByTyping;
        leavingSearchByTyping = false;
        clearTimeout(searchDebounce); // a search that was waiting must not run after this navigation
        if (!stillTyping) {
            const searchInput = document.getElementById('site-search-input');
            if (searchInput) searchInput.blur();
        }
        if (e.state) {
            restoreState(e.state);
        } else {
            // אם אין state, חזרה לקטגוריות
            showCategoriesView();
        }
    });
}

function pushHistoryState(view, categoryId = null, subcategoryId = null) {
    const state = { view, categoryId, subcategoryId };
    history.pushState(state, '', window.location.pathname);
}

function restoreState(state) {
    if (state.view === 'categories') {
        showCategoriesView();
    } else if (state.view === 'subcategories' && state.categoryId) {
        const subs = subcategories.filter(s => s.categoryId === state.categoryId);
        if (subs.length > 0) {
            showSubcategoriesWithoutHistory(state.categoryId, subs);
        } else {
            showCategoriesView();
        }
    } else if (state.view === 'products') {
        // Each search step in the history carries its own text
        if (state.categoryId === SEARCH_VIEW && state.query) currentSearchQuery = state.query;
        showProductsWithoutHistory(state.categoryId, state.subcategoryId);
    }
}

function showCategoriesView() {
    clearTimeout(searchDebounce); // a search that was waiting must not override this screen
    currentView = 'categories';
    currentCategoryId = null;
    currentSubcategoryId = null;
    categoriesSection.style.display = 'block';
    subcategoriesSection.style.display = 'none';
    document.getElementById('products').style.display = 'block';
    currentCategoryTitle.textContent = 'מוצרים נבחרים';
    hideProductsBackButton();
    setEmptyProductsText(EMPTY_CATEGORY_TEXT);
    renderHomepageProducts();
    renderSubcategoryChips(null, null);
    setActiveNav('all');
    syncSearchField();
    syncChrome();
}

// ===== Screen name for the stylesheet + marked tab in the bottom bar =====
// body[data-view] is "categories" (home), "subcategories" or "products". The marked tab is
// home on the home screen, search on search results, categories anywhere else.
function syncChrome() {
    document.body.dataset.view = currentView;
    const marked = currentView === 'categories' ? 'tab-home' : (isSearchView() ? 'tab-search' : 'tab-categories');
    document.querySelectorAll('.tabbar .tab').forEach(tab => {
        if (tab.id === marked) tab.setAttribute('aria-current', 'page');
        else tab.removeAttribute('aria-current');
    });
}

// Home screen from anywhere. Adds a history step only when the screen really changes.
function goHome() {
    if (currentView !== 'categories') {
        showCategoriesView();
        pushHistoryState('categories');
    }
}

// Moves the page at once to where "apply" puts it. A smooth scroll that is still running
// keeps moving the page for a frame after an instant jump (measured: the page ended 10-100px
// away from where it was sent), so the jump is repeated on the next two frames.
function jumpScroll(apply) {
    apply();
    let frames = 2;
    const again = () => {
        apply();
        if (--frames > 0) requestAnimationFrame(again);
    };
    requestAnimationFrame(again);
}

function jumpToTop() {
    jumpScroll(() => window.scrollTo({ top: 0, behavior: 'instant' }));
}

// Cursor into the search field, with the field on screen (top bar button and search tab).
// Called straight from the tap, so a phone opens its keyboard.
function focusSearchField() {
    const input = document.getElementById('site-search-input');
    if (!input) return;
    closeMobileMenu();
    jumpToTop();
    input.focus({ preventScroll: true });
}

// ===== Subcategory chips above a product list =====
// Shown inside a category that has subcategories: "all" + one chip per subcategory. A chip
// swaps the list in place and replaces the current history step, so the phone's Back button
// still returns to the subcategory screen and not through every chip that was tapped.
function renderSubcategoryChips(categoryId, subcategoryId) {
    const wrap = document.getElementById('subcategory-chips');
    if (!wrap) return;
    const subs = categoryId ? subcategories.filter(s => s.categoryId === categoryId) : [];
    if (subs.length === 0) {
        wrap.hidden = true;
        wrap.innerHTML = '';
        delete wrap.dataset.signature;
        return;
    }
    // Same category, same marked chip, same names: leave the row alone. A background update
    // of the catalogue must not rebuild it under the visitor's finger or move its scroll.
    const signature = JSON.stringify([categoryId, subcategoryId || null, subs.map(sub => [sub.id, sub.name])]);
    if (!wrap.hidden && wrap.dataset.signature === signature) return;
    wrap.dataset.signature = signature;
    const keepScroll = wrap.scrollLeft;
    wrap.innerHTML = '';
    let marked = null;
    [{ id: null, name: 'הכל' }].concat(subs).forEach(sub => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip';
        chip.textContent = sub.name; // text, never HTML
        const on = (sub.id || null) === (subcategoryId || null);
        chip.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) marked = chip;
        chip.addEventListener('click', () => {
            if ((sub.id || null) === (currentSubcategoryId || null)) return;
            showProductsWithoutHistory(categoryId, sub.id);
            history.replaceState({ view: 'products', categoryId, subcategoryId: sub.id }, '', window.location.pathname);
        });
        wrap.appendChild(chip);
    });
    wrap.hidden = false;
    wrap.scrollLeft = keepScroll;
    // The marked chip must be visible inside the row (the row scrolls sideways, the page does not move)
    if (marked) {
        const row = wrap.getBoundingClientRect();
        const box = marked.getBoundingClientRect();
        if (box.left < row.left) wrap.scrollLeft -= (row.left - box.left + 16);
        else if (box.right > row.right) wrap.scrollLeft += (box.right - row.right + 16);
    }
}

// ===== Search by product name or SKU =====
function setEmptyProductsText(text) {
    const el = noProducts ? noProducts.querySelector('p') : null;
    if (el) el.textContent = text;
}

function isSearchView() {
    return currentView === 'products' && currentCategoryId === SEARCH_VIEW;
}

// Keeps the field in step with the screen: the search text on the results, empty anywhere
// else. Never touches the field while the visitor is typing in it.
function syncSearchField() {
    const input = document.getElementById('site-search-input');
    const clear = document.getElementById('site-search-clear');
    if (!input) return;
    if (document.activeElement !== input) input.value = isSearchView() ? currentSearchQuery : '';
    if (clear) clear.hidden = input.value === '';
}

function searchHistoryState() {
    return { view: 'products', categoryId: SEARCH_VIEW, subcategoryId: null, query: currentSearchQuery };
}

// Reads the field and shows the results (two letters and up) or leaves them.
// The whole search is ONE step in the browser history: entering the results adds the step,
// typing more updates it, and deleting the text goes back over it - so clearing a search
// never leaves a dead step for the Back button.
function applySearchInput() {
    const input = document.getElementById('site-search-input');
    if (!input) return;
    const query = input.value.trim();
    if (query.length >= SEARCH_MIN_CHARS) {
        const alreadyInResults = isSearchView();
        currentSearchQuery = query;
        showProductsWithoutHistory(SEARCH_VIEW, null);
        if (alreadyInResults) {
            history.replaceState(searchHistoryState(), '', window.location.pathname);
        } else {
            history.pushState(searchHistoryState(), '', window.location.pathname);
        }
    } else if (isSearchView()) {
        // The text was deleted: return to the screen the search started from
        leavingSearchByTyping = true;
        history.back();
    }
}

function setupSearch() {
    const form = document.getElementById('site-search');
    const input = document.getElementById('site-search-input');
    const clear = document.getElementById('site-search-clear');
    if (!form || !input) return;
    form.addEventListener('submit', (e) => {
        e.preventDefault(); // Enter must not reload the page
        clearTimeout(searchDebounce);
        applySearchInput();
        input.blur(); // closes the phone keyboard so the results are visible
    });
    input.addEventListener('input', () => {
        if (clear) clear.hidden = input.value === '';
        clearTimeout(searchDebounce);
        searchDebounce = setTimeout(applySearchInput, 250);
    });
    if (clear) clear.addEventListener('click', () => {
        input.value = '';
        clear.hidden = true;
        clearTimeout(searchDebounce);
        applySearchInput();
        input.focus();
    });
}

// True while the home page lists a sample of the catalogue. The count next to the heading
// then reads "מתוך N מוצרים בקטלוג" (N = the whole catalogue) instead of the size of the list.
let showingHomeSample = false;
function setHomeSample(on) {
    showingHomeSample = on;
    if (productsCountEl && productsCountEl.parentElement) productsCountEl.parentElement.classList.toggle('is-sample', on);
}

// Homepage shows a curated sample (1-2 per category) instead of the full catalog,
// so the page has a reachable bottom (footer). The full catalog stays one click away.
function renderHomepageProducts() {
    const sample = getHomepageSampleProducts();
    if (sample.length > 0) {
        setHomeSample(true);
        currentCategoryTitle.textContent = 'מוצרים נבחרים';
        renderProducts(sample);
    } else {
        // No categorized products (or data not loaded yet) - fall back to everything
        setHomeSample(false);
        renderProducts();
        currentCategoryTitle.textContent = 'כל המוצרים';
    }
    const viewAllWrap = document.getElementById('view-all-wrap');
    if (viewAllWrap) viewAllWrap.style.display = currentFilteredProducts.length > 0 ? 'block' : 'none';
}

// ===== Create Selection Modal =====
function createSelectionModal() {
    if (document.getElementById('selection-modal')) return;
    
    const modal = document.createElement('div');
    modal.className = 'selection-modal-overlay';
    modal.id = 'selection-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'בחירת מידה וצבע');
    modal.innerHTML = `
        <div class="selection-modal">
            <button class="selection-modal-close" id="selection-modal-close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>
            <div class="selection-modal-header">
                <div class="selection-modal-image" id="selection-modal-image"></div>
                <div class="selection-modal-info">
                    <h3 id="selection-modal-name"></h3>
                    <p id="selection-modal-sku"></p>
                </div>
            </div>
            <div class="selection-modal-body">
                <div class="selection-existing" id="selection-existing" style="display: none;"></div>
                <div class="selection-group" id="selection-sizes-group" style="display: none;">
                    <label>בחר מידה:</label>
                    <div class="selection-options" id="selection-sizes"></div>
                </div>
                <div class="selection-group" id="selection-colors-group" style="display: none;">
                    <label id="selection-colors-label">בחר צבע:</label>
                    <div class="selection-options" id="selection-colors"></div>
                </div>
                <div class="selection-modal-price" id="selection-modal-price"></div>
                <div class="selection-note" id="selection-note" style="display: none;">
                    <span>💡</span> ניתן להוסיף גם בלי לבחור מידה/צבע
                </div>
            </div>
            <div class="selection-modal-footer">
                <button class="btn-add-favorite" id="btn-add-favorite">
                    <svg viewBox="0 0 24 24">
                        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                    </svg>
                    <span id="btn-add-favorite-label">הוסף למועדפים</span>
                </button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    
    // Event listeners
    document.getElementById('selection-modal-close').addEventListener('click', closeSelectionModal);
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeSelectionModal();
    });
    document.getElementById('btn-add-favorite').addEventListener('click', confirmAddToFavorites);
}

// The product the selection window is open for. Only the id is kept, so a background
// catalogue update cannot leave the window holding a stale product object.
function getPendingProduct() {
    if (!pendingFavoriteProduct) return null;
    return products.find(p => p.id === pendingFavoriteProduct.productId) || null;
}

// Size / colour currently marked in the selection window (null when none)
function getSelectionModalChoice() {
    const sizeBtn = document.querySelector('#selection-sizes .selection-option.selected');
    const colorBtn = document.querySelector('#selection-colors .selection-option.selected');
    return {
        size: sizeBtn ? sizeBtn.dataset.value : null,
        color: colorBtn ? colorBtn.dataset.value : null
    };
}

// Fills one group of options. Values go in through textContent / dataset, never through
// HTML strings, so quotes in a value (ס"מ, בוצ'ר) cannot break it.
function fillSelectionOptions(container, values, type, selectedValue) {
    container.innerHTML = '';
    values.forEach(value => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'selection-option';
        btn.dataset.type = type;
        btn.dataset.value = value;
        btn.textContent = value;
        if (value === selectedValue) btn.classList.add('selected');
        btn.addEventListener('click', () => {
            container.querySelectorAll('.selection-option').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            updateSelectionModalPrice();
        });
        container.appendChild(btn);
    });
}

function updateSelectionModalPrice() {
    const priceEl = document.getElementById('selection-modal-price');
    const product = getPendingProduct();
    if (!priceEl || !product) return;
    if (product.hidePrice) {
        priceEl.innerHTML = '<span class="quote-text">קבל הצעת מחיר</span>';
        return;
    }
    const { size, color } = getSelectionModalChoice();
    priceEl.innerHTML = priceHtml(CatalogLogic.getPriceInfo(product, size, color));
}

// "Already in the list" block: each saved variant of this product with its own remove button
let lastExistingRemoveAt = 0;
function renderSelectionExisting() {
    const box = document.getElementById('selection-existing');
    const label = document.getElementById('btn-add-favorite-label');
    const product = getPendingProduct();
    if (!box || !product) return;
    const entries = getFavoritesOf(product.id);
    if (label) label.textContent = entries.length > 0 ? 'הוסף מידה/צבע נוסף' : 'הוסף למועדפים';
    box.innerHTML = '';
    if (entries.length === 0) {
        box.style.display = 'none';
        return;
    }
    const title = document.createElement('div');
    title.className = 'selection-existing-title';
    title.textContent = 'כבר ברשימה:';
    box.appendChild(title);
    entries.forEach(fav => {
        const row = document.createElement('div');
        row.className = 'selection-existing-item';
        const parts = [];
        if (fav.selectedSize) parts.push('מידה: ' + fav.selectedSize);
        if (fav.selectedColor) parts.push(getProductColorsLabel(product, 'singular') + ': ' + fav.selectedColor);
        const qty = Math.max(1, parseInt(fav.quantity) || 1);
        const text = document.createElement('span');
        text.textContent = (parts.length ? parts.join(' | ') : 'בלי מידה/צבע') + (qty > 1 ? ' ×' + qty : '');
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'selection-existing-remove';
        remove.setAttribute('aria-label', 'הסר מהרשימה');
        remove.textContent = 'הסר'; // a word, so it cannot be mistaken for the window's close button
        remove.addEventListener('click', () => {
            // The list is redrawn after a removal and the next row lands under the finger:
            // a second tap right away must not remove that one too
            if (Date.now() - lastExistingRemoveAt < 400) return;
            lastExistingRemoveAt = Date.now();
            removeFavoriteEntry(fav.id, fav.selectedSize, fav.selectedColor);
            if (getFavoritesOf(product.id).length === 0) {
                closeSelectionModal();
            } else {
                renderSelectionExisting();
            }
        });
        row.appendChild(text);
        row.appendChild(remove);
        box.appendChild(row);
    });
    box.style.display = 'block';
}

// ===== Open Selection Modal =====
// preselected: what the customer already chose in the product window. A dimension with a
// single value is marked automatically.
function openSelectionModal(product, sourceButton, preselected = { size: null, color: null }) {
    // The second tap of a double tap on a heart must not land on the window that just
    // opened (it would close it at once, or pick a size the visitor never chose)
    shieldTaps();
    pendingFavoriteProduct = { productId: product.id, sourceButton };
    
    const modal = document.getElementById('selection-modal');
    const modalImage = document.getElementById('selection-modal-image');
    const modalName = document.getElementById('selection-modal-name');
    const modalSku = document.getElementById('selection-modal-sku');
    const sizesGroup = document.getElementById('selection-sizes-group');
    const colorsGroup = document.getElementById('selection-colors-group');
    const sizesContainer = document.getElementById('selection-sizes');
    const colorsContainer = document.getElementById('selection-colors');
    const selectionNote = document.getElementById('selection-note');
    const auto = CatalogLogic.getAutoSelection(product);
    const sizes = product.sizes || [];
    const colors = product.colors || [];
    
    // Set product info
    modalImage.innerHTML = '';
    const img = document.createElement('img');
    img.alt = product.name || '';
    img.onerror = function () { this.onerror = null; this.src = 'images/placeholder.svg'; };
    img.src = getProductImages(product)[0];
    modalImage.appendChild(img);
    modalName.textContent = product.name;
    modalSku.textContent = `מק"ט: ${product.sku || '-'}`;
    
    sizesGroup.style.display = sizes.length > 0 ? 'block' : 'none';
    fillSelectionOptions(sizesContainer, sizes, 'size', (preselected && preselected.size) || auto.size);

    colorsGroup.style.display = colors.length > 0 ? 'block' : 'none';
    if (colors.length > 0) {
        document.getElementById('selection-colors-label').textContent = getProductColorsLabel(product, 'select');
    }
    fillSelectionOptions(colorsContainer, colors, 'color', (preselected && preselected.color) || auto.color);
    
    // Show note if there are options to select
    selectionNote.style.display = (sizes.length > 0 || colors.length > 0) ? 'flex' : 'none';

    renderSelectionExisting();
    updateSelectionModalPrice();
    
    modal.classList.add('active');
    // Always start at the top (the scrolling part keeps its position between openings)
    const scrollArea = modal.querySelector('.selection-modal-body');
    if (scrollArea) scrollArea.scrollTop = 0;
    // Lock body scroll - only if not already locked by another modal (e.g. the product
    // modal). When body is already fixed, window.scrollY is 0 and saving it would
    // overwrite the user's real position - dumping them at the top on close.
    if (document.body.style.position !== 'fixed') {
        document.body.dataset.scrollY = window.scrollY;
        document.body.style.position = 'fixed';
        document.body.style.top = `-${document.body.dataset.scrollY}px`; // the saved value: after "fixed" the page's own scroll reads 0
        document.body.style.width = '100%';
        document.body.style.overflow = 'hidden';
    }
}

// For a moment after a window closes, taps are swallowed: the second tap of a double tap
// would otherwise land on whatever is behind the window (a product card, usually).
function shieldTaps() {
    if (document.querySelector('.tap-shield')) return;
    const shield = document.createElement('div');
    shield.className = 'tap-shield';
    document.body.appendChild(shield);
    setTimeout(() => shield.remove(), 350);
}

// ===== Close Selection Modal =====
function closeSelectionModal() {
    const modal = document.getElementById('selection-modal');
    if (modal.classList.contains('active')) shieldTaps();
    modal.classList.remove('active');
    pendingFavoriteProduct = null;
    
    // Restore body scroll - but not while the product modal is still open (it owns the lock)
    if (!productModal.classList.contains('active')) {
        const scrollY = document.body.dataset.scrollY || '0';
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.width = '';
        document.body.style.overflow = '';
        window.scrollTo({ top: parseInt(scrollY), behavior: 'instant' });
    }

    // Clear selections
    document.querySelectorAll('#selection-modal .selection-option').forEach(btn => {
        btn.classList.remove('selected');
    });
}

// ===== Confirm Add to Favorites =====
function confirmAddToFavorites() {
    if (!pendingFavoriteProduct) return;
    
    const { productId, sourceButton } = pendingFavoriteProduct;
    const { size, color } = getSelectionModalChoice();
    
    // The product can disappear while the window is open (deleted in the admin panel)
    const live = getPendingProduct();
    const stillExists = !!live && !live.hidden;
    if (stillExists) {
        addToFavorites(productId, size, color, sourceButton);
    }
    
    closeSelectionModal();
    
    // הצגת אנימציית הצלחה וסגירת מודל המוצר
    if (productModal.classList.contains('active')) {
        if (stillExists) {
            showAddedToFavoritesAnimation(closeProductModalIfOpen);
        } else {
            // Nothing was added: no "added" animation, just leave the stale product window
            closeProductModal();
        }
    }
}

// Runs when the "added" animation ends. If the visitor already closed the product window
// (Escape), closing it again would throw the page back to an old scroll position.
function closeProductModalIfOpen() {
    if (productModal.classList.contains('active')) closeProductModal();
}

// ===== Added to Favorites Animation =====
function showAddedToFavoritesAnimation(callback) {
    // יצירת אלמנט האנימציה
    const overlay = document.createElement('div');
    overlay.className = 'favorites-success-overlay';
    overlay.innerHTML = `
        <div class="favorites-success-content">
            <div class="favorites-success-icon">
                <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                </svg>
            </div>
            <div class="favorites-success-text">נוסף למועדפים!</div>
        </div>
    `;
    
    document.body.appendChild(overlay);
    
    // הפעלת האנימציה
    requestAnimationFrame(() => {
        overlay.classList.add('active');
    });
    
    // סגירה אחרי 1.2 שניות
    setTimeout(() => {
        overlay.classList.remove('active');
        setTimeout(() => {
            overlay.remove();
            if (callback) callback();
        }, 300);
    }, 1200);
}

// ===== Favourites helpers =====
// A favourites row is one product + size + colour (CatalogLogic.favoriteKey), so the same
// product can be listed in several variants. Saved shape is unchanged:
// { id, selectedSize, selectedColor, quantity }.
function isProductInFavorites(productId) {
    return favorites.some(fav => fav.id === productId);
}

function getFavoritesOf(productId) {
    return favorites.filter(fav => fav.id === productId);
}

function findFavoriteEntry(productId, selectedSize, selectedColor) {
    const key = CatalogLogic.favoriteKey({ id: productId, selectedSize, selectedColor });
    return favorites.find(fav => CatalogLogic.favoriteKey(fav) === key);
}

// Entries the customer can actually see: the product exists and is not hidden.
// Hidden products stay saved, so they return if the owner shows them again.
function getVisibleFavorites() {
    return favorites.filter(fav => {
        const product = products.find(p => p.id === fav.id);
        return product && !product.hidden;
    });
}

function saveFavorites() {
    safeSetStorage('glasseria_favorites', JSON.stringify(favorites));
    updateFavoritesCount();
    renderFavoritesList();
}

// Card heart and the open product-window button follow "is this product in the list?"
function syncFavoriteButtons(productId) {
    const active = isProductInFavorites(productId);
    document.querySelectorAll('.product-card .favorite-btn').forEach(btn => {
        if (btn.dataset.id === productId) btn.classList.toggle('active', active);
    });
    const modalBtn = document.querySelector('.modal-favorite-btn');
    if (modalBtn && modalBtn.dataset.id === productId) {
        // red ("active") only while the button really says "remove"
        modalBtn.classList.toggle('active', modalFavoriteIsRemove(productId));
        const label = modalBtn.querySelector('.modal-favorite-label');
        if (label) label.textContent = modalFavoriteLabel(productId);
    }
}

// ===== Add to Favorites =====
function addToFavorites(productId, selectedSize, selectedColor, button) {
    const existing = findFavoriteEntry(productId, selectedSize, selectedColor);
    if (existing) {
        // Same product in the same size and colour: one row, higher quantity
        existing.quantity = Math.max(1, parseInt(existing.quantity) || 1) + 1;
    } else {
        favorites.push({
            id: productId,
            selectedSize: selectedSize || null,
            selectedColor: selectedColor || null,
            quantity: 1
        });
    }

    if (button) {
        button.classList.add('active');
    }

    saveFavorites();

    // Analytics: favorite adds (intent signal). One per product per session.
    const favProduct = products.find(p => p.id === productId);
    logEventOnce('fav:' + productId, 'favorite_add', {
        productId: productId,
        productName: favProduct ? favProduct.name : ''
    });

    syncFavoriteButtons(productId);
}

// ===== Remove from Favorites =====
// Removes exactly one row (that product in that size and colour)
function removeFavoriteEntry(productId, selectedSize, selectedColor) {
    const entry = findFavoriteEntry(productId, selectedSize, selectedColor);
    if (!entry) return;
    favorites.splice(favorites.indexOf(entry), 1);
    saveFavorites();
    syncFavoriteButtons(productId);
}

// Removes every row of the product
function removeAllFavoritesOf(productId) {
    favorites = favorites.filter(fav => fav.id !== productId);
    saveFavorites();
    syncFavoriteButtons(productId);
}

// ===== Toggle Favorite (the heart on a product card) =====
// A product "has a real choice" when some dimension offers more than one value.
function hasRealChoice(product) {
    const auto = CatalogLogic.getAutoSelection(product);
    return !CatalogLogic.isSelectionComplete(product, auto.size, auto.color);
}

function toggleFavorite(productId, button, product = null) {
    const item = product || products.find(p => p.id === productId);
    if (!item) return;
    const auto = CatalogLogic.getAutoSelection(item);

    if (isProductInFavorites(productId)) {
        if (hasRealChoice(item)) {
            // Never delete silently: show what is listed, offer another size/colour or removal
            openSelectionModal(item, button);
        } else {
            removeAllFavoritesOf(productId);
        }
        return;
    }

    if (hasRealChoice(item)) {
        openSelectionModal(item, button, auto);
    } else {
        // Nothing to choose: single values (if any) are saved as they are
        addToFavorites(productId, auto.size, auto.color, button);
    }
}

// Label of the favourite button inside the product window
// With a real choice the button always adds (another size/colour is allowed);
// without one it keeps the add / remove toggle.
function modalFavoriteIsRemove(productId) {
    const product = products.find(p => p.id === productId);
    if (product && hasRealChoice(product)) return false;
    return isProductInFavorites(productId);
}

function modalFavoriteLabel(productId) {
    return modalFavoriteIsRemove(productId) ? 'הסר מהמועדפים' : 'הוסף למועדפים';
}

// ===== Create Lightbox Element =====
function createLightbox() {
    // Check if lightbox already exists
    if (document.getElementById('image-lightbox')) return;
    
    const lightbox = document.createElement('div');
    lightbox.className = 'image-lightbox';
    lightbox.id = 'image-lightbox';
    lightbox.innerHTML = `
        <button class="lightbox-close" id="lightbox-close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18"/>
                <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
        </button>
        <button class="lightbox-arrow prev" id="lightbox-prev">
            <svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <img alt="תמונה מוגדלת" id="lightbox-image">
        <button class="lightbox-arrow next" id="lightbox-next">
            <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
        <div class="lightbox-counter" id="lightbox-counter">1 / 1</div>
    `;
    document.body.appendChild(lightbox);
    
    // Event listeners for lightbox
    const lightboxEl = document.getElementById('image-lightbox');
    const lightboxClose = document.getElementById('lightbox-close');
    const lightboxPrev = document.getElementById('lightbox-prev');
    const lightboxNext = document.getElementById('lightbox-next');
    const lightboxImage = document.getElementById('lightbox-image');
    
    // Close lightbox
    lightboxClose.addEventListener('click', closeLightbox);
    lightboxEl.addEventListener('click', (e) => {
        if (e.target === lightboxEl || e.target === lightboxImage) {
            closeLightbox();
        }
    });
    
    // Navigation
    // prev button (RIGHT side, arrow points left) = go to PREVIOUS image
    lightboxPrev.addEventListener('click', (e) => {
        e.stopPropagation();
        navigateLightbox(-1); // Go to previous (index - 1)
    });
    
    // next button (LEFT side, arrow points right) = go to NEXT image
    lightboxNext.addEventListener('click', (e) => {
        e.stopPropagation();
        navigateLightbox(1); // Go to next (index + 1)
    });
    
    // Keyboard navigation
    document.addEventListener('keydown', (e) => {
        if (!lightboxEl.classList.contains('active')) return;
        
        if (e.key === 'Escape') closeLightbox();
        // RTL: Right arrow = next (reading direction), Left arrow = previous
        const isRTL = document.documentElement.dir === 'rtl';
        if (e.key === 'ArrowRight') navigateLightbox(isRTL ? 1 : -1);
        if (e.key === 'ArrowLeft') navigateLightbox(isRTL ? -1 : 1);
    });
    
    // Swipe support for mobile
    let touchStartX = 0;
    let touchEndX = 0;
    
    lightboxEl.addEventListener('touchstart', (e) => {
        touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });
    
    lightboxEl.addEventListener('touchend', (e) => {
        touchEndX = e.changedTouches[0].screenX;
        handleLightboxSwipe();
    }, { passive: true });
    
    function handleLightboxSwipe() {
        const swipeThreshold = 50;
        const diff = touchStartX - touchEndX;
        
        if (Math.abs(diff) > swipeThreshold) {
            if (diff > 0) {
                // Swiped left = go to next image
                navigateLightbox(1);
            } else {
                // Swiped right = go to previous image
                navigateLightbox(-1);
            }
        }
    }
}

// ===== Open Lightbox =====
function openLightbox(images, startIndex = 0) {
    lightboxImages = images;
    lightboxCurrentIndex = startIndex;
    
    const lightbox = document.getElementById('image-lightbox');
    const lightboxImage = document.getElementById('lightbox-image');
    const lightboxCounter = document.getElementById('lightbox-counter');
    const lightboxPrev = document.getElementById('lightbox-prev');
    const lightboxNext = document.getElementById('lightbox-next');
    
    // Set image
    lightboxImage.src = lightboxImages[lightboxCurrentIndex];
    
    // Update counter
    if (lightboxImages.length > 1) {
        lightboxCounter.style.display = 'block';
        lightboxCounter.textContent = `${lightboxCurrentIndex + 1} / ${lightboxImages.length}`;
        lightboxPrev.style.display = 'flex';
        lightboxNext.style.display = 'flex';
    } else {
        lightboxCounter.style.display = 'none';
        lightboxPrev.style.display = 'none';
        lightboxNext.style.display = 'none';
    }
    
    // Show lightbox
    lightbox.classList.add('active');
    // Note: body scroll is already locked by the modal that opened this lightbox
}

// ===== Close Lightbox =====
function closeLightbox() {
    const lightbox = document.getElementById('image-lightbox');
    lightbox.classList.remove('active');
    // Note: don't restore body scroll here - the modal handles it
}

// ===== Navigate Lightbox =====
function navigateLightbox(direction) {
    if (lightboxImages.length <= 1) return;
    
    lightboxCurrentIndex += direction;
    
    // Loop around
    if (lightboxCurrentIndex < 0) {
        lightboxCurrentIndex = lightboxImages.length - 1;
    } else if (lightboxCurrentIndex >= lightboxImages.length) {
        lightboxCurrentIndex = 0;
    }
    
    const lightboxImage = document.getElementById('lightbox-image');
    const lightboxCounter = document.getElementById('lightbox-counter');
    
    // Add fade effect
    lightboxImage.style.opacity = '0';
    
    setTimeout(() => {
        lightboxImage.src = lightboxImages[lightboxCurrentIndex];
        lightboxCounter.textContent = `${lightboxCurrentIndex + 1} / ${lightboxImages.length}`;
        lightboxImage.style.opacity = '1';
    }, 150);
}

// ===== Load All Data =====
let dataLoadRetries = 0;
const MAX_RETRIES = 3;
let categoriesLoaded = false;
let subcategoriesLoaded = false;
let productsLoaded = false;
let loadingTimeout = null;
let slowHintTimeout = null; // Promoted to module scope so it can be cleared from anywhere
let initialLoadDone = false; // Track if we got real (non-cache) data at least once
let fallbackInProgress = false; // Guard against concurrent loadDataWithGet calls
let listenersCancelled = false; // Guard against queued onSnapshot callbacks after unsubscribe
// Store unsubscribe functions to prevent duplicate listeners on retry
let unsubCategories = null;
let unsubSubcategories = null;
let unsubProducts = null;

function sortProducts(arr) {
    arr.sort((a, b) => {
        if (a.order !== undefined && b.order !== undefined) return a.order - b.order;
        if (a.order !== undefined) return -1;
        if (b.order !== undefined) return 1;
        const aTime = a.createdAt?.toMillis?.() || 0;
        const bTime = b.createdAt?.toMillis?.() || 0;
        return bTime - aTime;
    });
}

function applyProductsData(loadMethod) {
    sortProducts(products);
    productsLoaded = true;
    fallbackInProgress = false; // Reset guard so future fallbacks can run
    if (slowHintTimeout) {
        clearTimeout(slowHintTimeout);
        slowHintTimeout = null;
    }
    if (loadingTimeout) {
        clearTimeout(loadingTimeout);
        loadingTimeout = null;
    }
    dataLoadRetries = 0;
    // Log load timing only on first load (not on live real-time updates)
    // Load-time logging. A cache-first paint is NOT a final verdict: with offline
    // persistence every returning visitor renders from cache first and the server
    // snapshot follows seconds later - logging the first (cache) event produced a false
    // "הוצג מגרסה שמורה" warning for every healthy returning visitor. Defer the cache
    // verdict; log it only if no server data arrives within 20s. A get-cache verdict
    // (server explicitly retried and failed) still logs immediately.
    if (!window._initialLoadLogged) {
        const finalizeLoadLog = (method) => {
            if (window._initialLoadLogged) return;
            window._initialLoadLogged = true;
            if (window._cacheVerdictTimer) {
                clearTimeout(window._cacheVerdictTimer);
                window._cacheVerdictTimer = null;
            }
            // Guard if logger failed to load (ad blockers) - rendering must never depend on it
            try {
                if (typeof GlasseriaLogger !== 'undefined') {
                    const duration = Date.now() - (window._glasseriaLoadStart || GlasseriaLogger.getSessionStart());
                    GlasseriaLogger.logLoadTime(method, products.length, duration);
                }
            } catch (e) { /* never block rendering on logging */ }
        };
        if ((loadMethod || 'onSnapshot') === 'onSnapshot-cache') {
            if (!window._cacheVerdictTimer) {
                window._cacheVerdictTimer = setTimeout(() => {
                    window._cacheVerdictTimer = null;
                    finalizeLoadLog('onSnapshot-cache');
                }, 20000);
            }
        } else {
            finalizeLoadLog(loadMethod || 'onSnapshot');
        }
    }
    showLoading(false);
    hideLoadingError();
    hideLoadingHint();
    // Clean favorites that reference deleted products
    const before = favorites.length;
    favorites = favorites.filter(fav => products.some(p => p.id === fav.id));
    // Rows saved by an older version without a single-value size / colour get it now, and
    // rows that then describe the same thing become one row
    const tidy = CatalogLogic.tidyFavorites(favorites, id => products.find(p => p.id === id) || null);
    if (tidy.changed) favorites = tidy.list;
    if (favorites.length !== before || tidy.changed) {
        safeSetStorage('glasseria_favorites', JSON.stringify(favorites));
    }
    updateFavoritesCount();
    // A list that is open right now must show the same products and prices that will be sent
    if (favoritesPanel && favoritesPanel.classList.contains('active')) renderFavoritesList();
    renderCategories();
    // The "מבצעים" link depends on the products, but the menu is drawn when the categories
    // arrive - often before the products. Redraw it when the link has to appear or disappear
    // (only then, so a background update never rebuilds a menu someone is tapping).
    if (categoriesLoaded) {
        const hasSales = products.some(p => !p.hidden && hasActiveSale(p));
        if (hasSales !== !!mainNav.querySelector('.nav-sale')) {
            redrawNavigation();
        }
    }
    if (currentView === 'products' && currentCategoryId) {
        showProductsWithoutHistory(currentCategoryId, currentSubcategoryId);
    } else if (currentView === 'products') {
        // "All products" view (opened from the homepage view-all button)
        showProductsWithoutHistory(null, null);
    } else {
        renderHomepageProducts();
    }
}

// Fallback: use get() instead of onSnapshot when realtime fails
const GET_MAX_RETRIES = 3;
const GET_RETRY_DELAYS = [2000, 4000, 6000]; // Increasing delay between retries
async function loadDataWithGet(attempt = 1) {
    // Guard against concurrent fallback calls (e.g. timeout + onSnapshot error firing together)
    if (fallbackInProgress && attempt === 1) {
        console.log('loadDataWithGet already in progress, skipping duplicate call');
        return;
    }
    fallbackInProgress = true;
    console.log(`Falling back to get() for data loading (attempt ${attempt}/${GET_MAX_RETRIES})...`);
    // Keep the same user-facing message throughout - no technical details
    showLoadingHint('החיבור איטי, הטעינה עשויה לקחת מספר שניות...');
    try {
        const [catSnap, subSnap, prodSnap] = await Promise.all([
            categoriesCollection.orderBy('order').get({ source: 'server' }),
            subcategoriesCollection.orderBy('order').get({ source: 'server' }),
            productsCollection.get({ source: 'server' })
        ]);

        categories = [];
        catSnap.forEach(doc => categories.push({ id: doc.id, ...doc.data() }));
        categoriesLoaded = true;
        renderCategories();
        redrawNavigation();

        subcategories = [];
        subSnap.forEach(doc => subcategories.push({ id: doc.id, ...doc.data() }));
        subcategoriesLoaded = true;

        products = [];
        prodSnap.forEach(doc => products.push({ id: doc.id, ...doc.data() }));
        applyProductsData('get-server');
        initialLoadDone = true;
        console.log(`Fallback loaded: ${products.length} products`);
    } catch (err) {
        console.error(`Fallback get() attempt ${attempt} failed:`, err);
        GlasseriaLogger.logLoadFailure('get-server', err.message || err.code || String(err), attempt);

        // Retry if we have attempts left
        if (attempt < GET_MAX_RETRIES) {
            const delay = GET_RETRY_DELAYS[attempt - 1] || 4000;
            showLoadingHint('החיבור איטי, הטעינה עשויה לקחת מספר שניות...');
            await new Promise(r => setTimeout(r, delay));
            return loadDataWithGet(attempt + 1);
        }

        // All retries exhausted - try from cache as last resort (products + categories + subcategories)
        try {
            const [catSnap, subSnap, prodSnap] = await Promise.all([
                categoriesCollection.orderBy('order').get({ source: 'cache' }).catch(() => null),
                subcategoriesCollection.orderBy('order').get({ source: 'cache' }).catch(() => null),
                productsCollection.get({ source: 'cache' })
            ]);

            if (prodSnap.size > 0) {
                // Load cached categories and subcategories if available (for navigation)
                if (catSnap && catSnap.size > 0) {
                    categories = [];
                    catSnap.forEach(doc => categories.push({ id: doc.id, ...doc.data() }));
                    categoriesLoaded = true;
                    renderCategories();
                    redrawNavigation();
                }
                if (subSnap && subSnap.size > 0) {
                    subcategories = [];
                    subSnap.forEach(doc => subcategories.push({ id: doc.id, ...doc.data() }));
                    subcategoriesLoaded = true;
                }

                products = [];
                prodSnap.forEach(doc => products.push({ id: doc.id, ...doc.data() }));
                applyProductsData('get-cache');
                showLoadingHint('נטען מגרסה שמורה. חלק מהמוצרים עשויים להיות לא מעודכנים.');
                console.log(`Cache fallback loaded: ${products.length} products, ${categories.length} categories`);
            } else {
                showLoadingError('לא הצלחנו לטעון את המוצרים. בדקו את החיבור לאינטרנט ונסו לרענן.');
                GlasseriaLogger.logLoadFailure('get-cache', 'Empty cache', attempt);
            }
        } catch (cacheErr) {
            showLoadingError('לא הצלחנו לטעון את המוצרים. בדקו את החיבור לאינטרנט ונסו לרענן.');
            GlasseriaLogger.logLoadFailure('get-cache', cacheErr.message || String(cacheErr), attempt);
        }
    }
}

async function loadAllData() {
    showLoading(true);
    categoriesLoaded = false;
    subcategoriesLoaded = false;
    productsLoaded = false;
    window._glasseriaLoadStart = Date.now();
    window._firestoreErrorLogged = false; // reset per load-phase: only one merged firestore error per load

    // Unsubscribe old listeners before creating new ones (prevents duplicates on retry)
    if (unsubCategories) { unsubCategories(); unsubCategories = null; }
    if (unsubSubcategories) { unsubSubcategories(); unsubSubcategories = null; }
    if (unsubProducts) { unsubProducts(); unsubProducts = null; }
    listenersCancelled = false; // Reset guard for fresh listeners

    // Determine timeout based on connection speed
    const conn = navigator.connection;
    const connType = conn ? conn.effectiveType : '4g';
    const isSlowNetwork = ['slow-2g', '2g', '3g'].includes(connType);
    const LOAD_TIMEOUT = isSlowNetwork ? 25000 : 12000; // 25s for slow, 12s for fast
    const HINT_DELAY = isSlowNetwork ? 2000 : 3000; // Show hint earlier on slow

    // Slow connection hint
    if (loadingTimeout) clearTimeout(loadingTimeout);
    slowHintTimeout = setTimeout(() => {
        if (!productsLoaded) {
            showLoadingHint('החיבור איטי, הטעינה עשויה לקחת מספר שניות...');
        }
    }, HINT_DELAY);

    // Timeout: adaptive based on connection speed, then fallback to get()
    loadingTimeout = setTimeout(() => {
        clearTimeout(slowHintTimeout);
        if (!productsLoaded) {
            console.warn(`Loading timeout - data not received in ${LOAD_TIMEOUT/1000}s, trying fallback...`);
            GlasseriaLogger.warn('load', `Timeout after ${LOAD_TIMEOUT/1000}s, trying fallback`, { retryCount: dataLoadRetries, connectionType: connType });
            // Unsubscribe failed listeners and mark as cancelled
            if (unsubCategories) { unsubCategories(); unsubCategories = null; }
            if (unsubSubcategories) { unsubSubcategories(); unsubSubcategories = null; }
            if (unsubProducts) { unsubProducts(); unsubProducts = null; }
            listenersCancelled = true;

            if (dataLoadRetries < MAX_RETRIES) {
                dataLoadRetries++;
                console.log(`Retry ${dataLoadRetries}/${MAX_RETRIES} using get()...`);
                showLoadingHint('החיבור איטי, הטעינה עשויה לקחת מספר שניות...');
                loadDataWithGet();
            } else {
                showLoadingError('נראה שהחיבור לאינטרנט איטי וטעינת המוצרים מתעכבת. נסו לרענן את הדף.');
                GlasseriaLogger.logLoadFailure('timeout', 'All retries exhausted', dataLoadRetries);
            }
        }
    }, LOAD_TIMEOUT);

    const handleError = (source) => (error) => {
        if (listenersCancelled) return; // Ignore errors from cancelled listeners
        console.error(`Error loading ${source}:`, error);
        // One merged log per load-phase instead of one per collection
        if (!window._firestoreErrorLogged) {
            window._firestoreErrorLogged = true;
            GlasseriaLogger.error('firestore', `onSnapshot error (${source}): ${error.message || error.code || error}`, {
                code: error.code || '',
                firstCollection: source
            });
        }
        // Don't immediately give up - try fallback
        if (!productsLoaded && source === 'products') {
            console.log(`onSnapshot error for ${source}, trying get() fallback...`);
            if (loadingTimeout) { clearTimeout(loadingTimeout); loadingTimeout = null; }
            loadDataWithGet();
        } else if (!productsLoaded) {
            // Category/subcategory error - less critical, try get for those
            console.warn(`onSnapshot error for ${source}, will retry via get if products also fail`);
        }
    };

    try {
        // Load categories
        unsubCategories = categoriesCollection.orderBy('order').onSnapshot((snapshot) => {
            if (listenersCancelled) return; // Queued callback after unsubscribe
            categories = [];
            snapshot.forEach((doc) => {
                categories.push({ id: doc.id, ...doc.data() });
            });
            categoriesLoaded = true;
            renderCategories();
            redrawNavigation();
            // The homepage sample is keyed off categories - recompute it if the user is on
            // the homepage and products resolved first (listener order isn't guaranteed)
            if (currentView === 'categories' && productsLoaded) {
                renderHomepageProducts();
            }
            checkAllDataLoaded();
        }, handleError('categories'));

        // Load subcategories
        unsubSubcategories = subcategoriesCollection.orderBy('order').onSnapshot((snapshot) => {
            if (listenersCancelled) return; // Queued callback after unsubscribe
            subcategories = [];
            snapshot.forEach((doc) => {
                subcategories.push({ id: doc.id, ...doc.data() });
            });
            subcategoriesLoaded = true;
            checkAllDataLoaded();
        }, handleError('subcategories'));

        // Load products - with fromCache awareness
        unsubProducts = productsCollection.onSnapshot((snapshot) => {
            if (listenersCancelled) return; // Queued callback after unsubscribe
            const isFromCache = snapshot.metadata.fromCache;

            // If snapshot is from cache and empty, DON'T clear products yet - wait for server data
            if (isFromCache && snapshot.size === 0 && !initialLoadDone) {
                console.log('Received empty cache snapshot, waiting for server data...');
                return; // Skip this empty cache snapshot
            }

            // If from cache but has data, show it as temporary while waiting for server
            if (isFromCache && snapshot.size > 0 && !initialLoadDone) {
                console.log(`Showing ${snapshot.size} cached products while loading from server...`);
            }

            products = [];
            snapshot.forEach((doc) => {
                products.push({ id: doc.id, ...doc.data() });
            });

            if (!isFromCache) {
                initialLoadDone = true;
            }

            applyProductsData(isFromCache ? 'onSnapshot-cache' : 'onSnapshot');

        }, handleError('products'));
    } catch (error) {
        console.error('Error setting up listeners:', error);
        GlasseriaLogger.error('firestore', `Listener setup failed: ${error.message || error}`, { code: error.code || '' });
        // Clean up any partially-created listeners
        if (unsubCategories) { unsubCategories(); unsubCategories = null; }
        if (unsubSubcategories) { unsubSubcategories(); unsubSubcategories = null; }
        if (unsubProducts) { unsubProducts(); unsubProducts = null; }
        listenersCancelled = true;
        // Try fallback before giving up
        loadDataWithGet();
    }
}

function checkAllDataLoaded() {
    if (categoriesLoaded && subcategoriesLoaded && productsLoaded && loadingTimeout) {
        clearTimeout(loadingTimeout);
        loadingTimeout = null;
    }
}

function showLoadingError(message) {
    hideSplash(); // the error element renders behind the fullscreen splash - reveal it
    let errorEl = document.getElementById('loading-error');
    if (!errorEl) {
        errorEl = document.createElement('div');
        errorEl.id = 'loading-error';
        errorEl.style.cssText = 'text-align:center;padding:20px;color:#c62828;font-weight:500;';
        const loadingParent = loadingEl ? loadingEl.parentNode : document.querySelector('.products-section .container');
        if (loadingParent) {
            loadingParent.insertBefore(errorEl, loadingEl ? loadingEl.nextSibling : null);
        }
    }
    errorEl.innerHTML = `<p>${message}</p><button onclick="location.reload()" style="margin-top:10px;padding:10px 24px;background:#1a1a1a;color:#fff;border:none;border-radius:8px;cursor:pointer;font-family:inherit;font-size:14px;min-height:44px;">רענן דף</button>`;
    errorEl.style.display = 'block';
    // Stop loading animation on error
    if (loadingEl) {
        const spinner = loadingEl.querySelector('.loading-logo-spin');
        if (spinner) spinner.style.animationPlayState = 'paused';
        const progress = loadingEl.querySelector('.loading-progress');
        if (progress) progress.style.display = 'none';
    }
}

function hideLoadingError() {
    const errorEl = document.getElementById('loading-error');
    if (errorEl) errorEl.style.display = 'none';
}

function showLoadingHint(message) {
    // Write into the splash slogan only while the splash is actually visible and data
    // hasn't loaded - otherwise the message lands in a hidden element and is never seen
    // (this was why "loaded from cache" / retry hints were invisible on slow loads)
    const splashVisible = loadingEl && !window._splashHidden &&
        loadingEl.style.display !== 'none' && !productsLoaded;
    const loadingSlogan = splashVisible ? loadingEl.querySelector('.loading-slogan') : null;
    if (loadingSlogan) {
        loadingSlogan.textContent = message;
        loadingSlogan.style.opacity = '0.7';
        loadingSlogan.style.animation = 'none';
        return;
    }
    // Fallback: create external hint element
    let hintEl = document.getElementById('loading-hint');
    if (!hintEl) {
        hintEl = document.createElement('div');
        hintEl.id = 'loading-hint';
        hintEl.style.cssText = 'text-align:center;padding:10px;color:#666;font-size:13px;';
        if (loadingEl && loadingEl.parentNode) {
            loadingEl.parentNode.insertBefore(hintEl, loadingEl.nextSibling);
        }
    }
    hintEl.textContent = message;
    hintEl.style.display = 'block';
}

function hideLoadingHint() {
    const hintEl = document.getElementById('loading-hint');
    if (hintEl) hintEl.style.display = 'none';
}

// ===== Show/Hide Loading =====
function showLoading(show) {
    if (!loadingEl) return;
    if (show) {
        window._splashHidden = false;
        loadingEl.style.display = 'flex';
    } else {
        // Data arrived - hide the splash, keeping a short minimum display time
        const MIN_SPLASH_MS = 1200;
        const elapsed = Date.now() - (window._splashShownAt || 0);
        setTimeout(hideSplash, Math.max(0, MIN_SPLASH_MS - elapsed));
    }
}

function hideSplash() {
    if (!loadingEl || window._splashHidden) return;
    window._splashHidden = true;
    loadingEl.classList.add('fade-out');
    setTimeout(() => {
        loadingEl.style.display = 'none';
        loadingEl.classList.remove('fade-out');
    }, 400);
}

// ===== Render Navigation =====
// Draws the menu again and keeps the row of the current screen marked (a background update
// of the categories used to throw the mark back to "הכל")
function redrawNavigation() {
    // The keyboard cursor may be on a row of the open menu: after the rows are drawn again it
    // returns to the same row (or to the first one), instead of being dropped on the page
    const cursorRow = mobileNav.contains(document.activeElement) ? document.activeElement : null;
    const cursorKey = cursorRow ? (cursorRow.dataset.category || cursorRow.className) : null;
    renderNavigation();
    setActiveNav(currentView === 'categories' ? 'all' : currentCategoryId);
    if (cursorRow && mobileNav.classList.contains('active')) {
        const rows = Array.from(mobileNav.querySelectorAll('.nav-link'));
        const again = rows.find(row => (row.dataset.category || row.className) === cursorKey) || rows[0];
        if (again) again.focus({ preventScroll: true });
    }
}

function renderNavigation() {
    const navLinks = categories.map(cat =>
        `<a href="#" class="nav-link" data-category="${cat.id}">${cat.name}</a>`
    ).join('');

    // "מבצעים" appears only when there are products with an active sale
    const hasSales = products.some(p => !p.hidden && hasActiveSale(p));
    const saleLink = hasSales
        ? `<a href="#" class="nav-link nav-sale" data-category="__sale__">מבצעים</a>`
        : '';

    // Contact rows appear only in the mobile menu (hidden in the desktop nav via CSS).
    // contactPhone is already sanitized to phone-safe characters in applyContactSettings
    const contactLinks = `
        <a href="${telHref(contactPhone)}" class="nav-link nav-phone">התקשרו: <span class="nav-phone-number">${contactPhone}</span></a>
        <a href="#" class="nav-link nav-callback">השארת פרטים</a>
    `;

    const linksHtml = `
        <a href="#" class="nav-link active" data-category="all">הכל</a>
        ${saleLink}
        ${navLinks}
        <a href="about.html" class="nav-link nav-about">אודות</a>
        ${contactLinks}
    `;
    mainNav.innerHTML = linksHtml;
    mobileNav.innerHTML = linksHtml;

    document.querySelectorAll('.nav-link:not(.nav-about):not(.nav-phone):not(.nav-callback)').forEach(link => {
        link.addEventListener('click', handleNavClick);
    });
    document.querySelectorAll('.nav-callback').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            closeMobileMenu();
            openLeadModal(false);
        });
    });
}

// ===== Render Categories =====
function renderCategories() {
    if (categories.length === 0) {
        categoriesGrid.innerHTML = `
            <div class="empty-state">
                <p>אין קטגוריות עדיין</p>
            </div>
        `;
        return;
    }
    
    categoriesGrid.innerHTML = categories.map(cat => {
        const productCount = products.filter(p => p.categoryId === cat.id && !p.hidden).length;
        return `
            <div class="category-card" data-category="${cat.id}">
                <div class="category-image">
                    <img src="${cat.image || 'images/placeholder.svg'}" alt="${cat.name}" loading="lazy" onerror="this.onerror=null;this.src='images/placeholder.svg'">
                </div>
                <div class="category-info">
                    <h3>${cat.name}</h3>
                    <span class="category-count">${productCount} מוצרים</span>
                    <span class="category-cta" aria-hidden="true">לצפייה ←</span>
                </div>
            </div>
        `;
    }).join('');
    
    document.querySelectorAll('.category-card').forEach(card => {
        card.addEventListener('click', () => handleCategoryClick(card.dataset.category));
    });
}

// ===== Handle Category Click =====
function handleCategoryClick(categoryId) {
    clearTimeout(searchDebounce); // a search that was waiting must not override this choice
    currentCategoryId = categoryId;
    const category = categories.find(c => c.id === categoryId);

    // Analytics: which categories people open (once per category per session)
    if (categoryId && categoryId !== '__sale__') {
        logEventOnce('cat:' + categoryId, 'category_view', {
            categoryId: categoryId, categoryName: category ? category.name : ''
        });
    }

    const subs = subcategories.filter(s => s.categoryId === categoryId);
    
    if (subs.length > 0) {
        showSubcategories(categoryId, subs);
    } else {
        showProducts(categoryId, null);
    }
}

// ===== Show Subcategories =====
function showSubcategories(categoryId, subs) {
    showSubcategoriesWithoutHistory(categoryId, subs);
    pushHistoryState('subcategories', categoryId, null);
    jumpToTop(); // a screen the visitor opened starts at its top
}

function showSubcategoriesWithoutHistory(categoryId, subs) {
    const category = categories.find(c => c.id === categoryId);
    
    currentView = 'subcategories';
    currentCategoryId = categoryId;
    categoriesSection.style.display = 'none';
    subcategoriesSection.style.display = 'block';
    subcategoriesTitle.textContent = category ? category.name : '';
    
    // Hide products section when showing subcategories
    document.getElementById('products').style.display = 'none';
    
    subcategoriesGrid.innerHTML = subs.map(sub => {
        const productCount = products.filter(p => p.subcategoryId === sub.id && !p.hidden).length;
        return `
            <div class="subcategory-card" data-subcategory="${sub.id}">
                <div class="subcategory-image">
                    <img src="${sub.image || 'images/placeholder.svg'}" alt="${sub.name}" loading="lazy" onerror="this.onerror=null;this.src='images/placeholder.svg'">
                </div>
                <div class="subcategory-info">
                    <h3>${sub.name}</h3>
                    <span class="subcategory-count">${productCount} מוצרים</span>
                </div>
            </div>
        `;
    }).join('');
    
    subcategoriesGrid.innerHTML = `
        <div class="subcategory-card all-in-category" data-subcategory="all">
            <div class="subcategory-image">
                <div class="all-icon">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M4 6h16M4 12h16M4 18h16"/>
                    </svg>
                </div>
            </div>
            <div class="subcategory-info">
                <h3>כל המוצרים</h3>
                <span class="subcategory-count">${products.filter(p => p.categoryId === categoryId && !p.hidden).length} מוצרים</span>
            </div>
        </div>
    ` + subcategoriesGrid.innerHTML;
    
    document.querySelectorAll('.subcategory-card').forEach(card => {
        card.addEventListener('click', () => {
            const subId = card.dataset.subcategory;
            if (subId === 'all') {
                showProducts(categoryId, null);
            } else {
                showProducts(categoryId, subId);
            }
        });
    });
    
    setActiveNav(categoryId);
    syncSearchField();
    syncChrome();
}

// ===== Show Products =====
function showProducts(categoryId, subcategoryId) {
    showProductsWithoutHistory(categoryId, subcategoryId);
    pushHistoryState('products', categoryId, subcategoryId);
    jumpToTop(); // a list the visitor opened starts at its top, heading and back link on screen
}

function showProductsWithoutHistory(categoryId, subcategoryId) {
    // Search results without a search text (the page was reloaded): nothing to show
    if (categoryId === SEARCH_VIEW && !currentSearchQuery) {
        showCategoriesView();
        return;
    }
    currentView = 'products';
    currentCategoryId = categoryId;
    currentSubcategoryId = subcategoryId;
    
    categoriesSection.style.display = 'none';
    subcategoriesSection.style.display = 'none';
    
    // Show products section
    document.getElementById('products').style.display = 'block';
    
    // Hidden products never appear on the public site
    const visible = products.filter(p => !p.hidden);
    let filtered = visible;
    let title = 'כל המוצרים';

    let emptyText = EMPTY_CATEGORY_TEXT;

    if (categoryId === SEARCH_VIEW) {
        // Search results - products whose name or SKU matches what was typed
        filtered = visible.filter(p => CatalogLogic.matchesSearch(p, currentSearchQuery));
        title = `תוצאות חיפוש: "${currentSearchQuery}"`;
        // Before the catalogue arrived nothing can be "not found" yet
        emptyText = productsLoaded ? `לא נמצאו מוצרים עבור "${currentSearchQuery}"` : 'המוצרים עדיין נטענים';
        showProductsBackButton(categoryId);
    } else if (categoryId === '__sale__') {
        // Virtual "מבצעים" category - all products with an active sale
        filtered = visible.filter(p => hasActiveSale(p));
        title = 'מבצעים';
        showProductsBackButton(categoryId);
    } else if (categoryId) {
        filtered = visible.filter(p => p.categoryId === categoryId);
        const cat = categories.find(c => c.id === categoryId);
        title = cat ? cat.name : '';

        if (subcategoryId) {
            filtered = filtered.filter(p => p.subcategoryId === subcategoryId);
            const sub = subcategories.find(s => s.id === subcategoryId);
            title = sub ? `${cat ? cat.name + ' - ' : ''}${sub.name}` : title;
        }

        // הצגת כפתור חזרה כשאנחנו בתוך קטגוריה
        showProductsBackButton(categoryId);
    } else {
        // תצוגת "כל המוצרים" (נפתחת מכפתור דף הבית) - כפתור החזרה מוביל לדף הבית
        showProductsBackButton(null);
    }

    const viewAllWrap = document.getElementById('view-all-wrap');
    if (viewAllWrap) viewAllWrap.style.display = 'none';
    currentCategoryTitle.textContent = title;
    setEmptyProductsText(emptyText);
    setHomeSample(false);
    renderProducts(filtered);
    const realCategory = categoryId && categoryId !== SEARCH_VIEW && categoryId !== '__sale__';
    renderSubcategoryChips(realCategory ? categoryId : null, subcategoryId);
    setActiveNav(categoryId);
    syncSearchField();
    syncChrome();
}

// ===== Products Back Button =====
function showProductsBackButton(categoryId) {
    const backBtn = document.getElementById('products-back-btn');
    if (backBtn) {
        backBtn.style.display = 'flex';
    }
}

function hideProductsBackButton() {
    const backBtn = document.getElementById('products-back-btn');
    if (backBtn) {
        backBtn.style.display = 'none';
    }
}

// ===== Render Products (Lazy Rendering) =====
function renderProducts(filteredProducts = null) {
    // Default (home "all products") must also exclude hidden products
    currentFilteredProducts = filteredProducts !== null ? filteredProducts : products.filter(p => !p.hidden);
    renderedCount = 0;

    productsGrid.innerHTML = '';
    productsGrid.style.display = 'grid';

    // Disconnect previous observer
    if (scrollObserver) {
        scrollObserver.disconnect();
        scrollObserver = null;
    }

    if (currentFilteredProducts.length === 0) {
        noProducts.style.display = 'block';
        productsGrid.style.display = 'none';
        productsCountEl.textContent = showingHomeSample ? String(products.filter(p => !p.hidden).length) : '0';
        return;
    }

    noProducts.style.display = 'none';
    renderNextBatch();
    setupScrollObserver();
}

function renderNextBatch() {
    if (renderedCount >= currentFilteredProducts.length) return;

    const end = Math.min(renderedCount + PRODUCTS_PER_BATCH, currentFilteredProducts.length);

    // Use DocumentFragment to batch DOM insertions (reduces reflows)
    const fragment = document.createDocumentFragment();
    const cardsToInit = [];

    for (let i = renderedCount; i < end; i++) {
        const product = currentFilteredProducts[i];
        const isFavorite = isProductInFavorites(product.id);
        const card = createProductCard(product, isFavorite, true); // skipCarouselInit=true
        fragment.appendChild(card);

        // Collect images for carousel init after DOM insertion
        const images = getProductImages(product);
        if (images.length > 0) {
            cardsToInit.push({ card, images });
        }
    }

    productsGrid.appendChild(fragment);
    renderedCount = end;

    // Initialize all carousels in a single requestAnimationFrame (instead of 20 separate setTimeouts)
    if (cardsToInit.length > 0 && typeof productCarousel !== 'undefined') {
        requestAnimationFrame(() => {
            cardsToInit.forEach(({ card, images }) => {
                productCarousel.initCardCarousel(card, images);
            });
        });
    }

    // Update counter. A home-page sample shows the size of the whole catalogue
    // ("מתוך 522 מוצרים בקטלוג" - the words around the number are in index.html)
    if (showingHomeSample) {
        productsCountEl.textContent = products.filter(p => !p.hidden).length;
    } else if (renderedCount < currentFilteredProducts.length) {
        productsCountEl.textContent = renderedCount + ' מתוך ' + currentFilteredProducts.length;
    } else {
        productsCountEl.textContent = currentFilteredProducts.length;
    }

    // Disconnect observer if all rendered
    if (renderedCount >= currentFilteredProducts.length && scrollObserver) {
        scrollObserver.disconnect();
        scrollObserver = null;
    }
}

function setupScrollObserver() {
    const sentinel = document.getElementById('products-sentinel');
    if (!sentinel) return;

    scrollObserver = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting && renderedCount < currentFilteredProducts.length) {
            renderNextBatch();
        }
    }, { rootMargin: '0px 0px 300px 0px' });

    scrollObserver.observe(sentinel);
}

// ===== Create Product Card (עם תמיכה בקרוסלה) =====
// ===== Sale / New helpers =====
// hasActiveSale lives in js/catalog-logic.js (aliased at the top of this file)

function isNewProduct(product) {
    const ms = product.createdAt?.toMillis?.() || (product.createdAt?.seconds ? product.createdAt.seconds * 1000 : 0);
    if (!ms) return false;
    const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
    return (Date.now() - ms) < THIRTY_DAYS;
}

// ===== Product images helper =====
// Legacy docs can hold empty-string entries ('' resolves to the page URL and fires
// a bogus image-error) - pick only real image URLs, with the placeholder as fallback
function getProductImages(product) {
    const raw = product.images && product.images.length > 0
        ? product.images
        : (product.image ? [product.image] : []);
    const clean = raw.filter(u => typeof u === 'string' && u.trim() !== '');
    return clean.length > 0 ? clean : ['images/placeholder.svg'];
}

// ===== Homepage sample: 1-2 products per category =====
// Per-category picks prefer active-sale / new products; remaining slots fill from the
// admin-controlled drag order (products are already globally sorted by 'order')
function getHomepageSampleProducts() {
    const visible = products.filter(p => !p.hidden);
    const sample = [];
    categories.forEach(cat => {
        const inCat = visible.filter(p => p.categoryId === cat.id);
        if (inCat.length === 0) return;
        const picks = [];
        inCat.forEach(p => {
            if (picks.length < 2 && (hasActiveSale(p) || isNewProduct(p))) picks.push(p);
        });
        inCat.forEach(p => {
            if (picks.length < 2 && picks.indexOf(p) === -1) picks.push(p);
        });
        sample.push(...picks);
    });
    return sample;
}

// Price HTML for cards/modal, honoring hidePrice, active sale, and variant "starting from"
// Struck regular price next to the discounted one. Shown while a sale is active and the
// cheapest price the visitor can still reach is below the regular price.
function isDiscounted(product, info) {
    return hasActiveSale(product) && info.price < Number(product.price);
}

function salePriceHtml(product, info, prefixHtml) {
    return '<span class="price-original">₪' + formatPrice(product.price) + '</span> ' +
           '<span class="price-sale">' + prefixHtml + '₪' + formatPrice(info.price) + '</span>';
}

function productPriceHtml(product) {
    if (product.hidePrice) return '<span class="quote-text">קבל הצעת מחיר</span>';
    const info = CatalogLogic.getPriceInfo(product, null, null);
    if (isDiscounted(product, info)) return salePriceHtml(product, info, info.isFrom ? 'החל מ-' : '');
    // Plain text on a card: "החל מ-" looks exactly like the price next to it
    return priceText(info);
}

function productBadgesHtml(product) {
    let b = '';
    if (hasActiveSale(product)) b += '<span class="product-badge badge-sale">מבצע</span>';
    if (isNewProduct(product)) b += '<span class="product-badge badge-new">חדש</span>';
    return b ? `<div class="product-badges">${b}</div>` : '';
}

function createProductCard(product, isFavorite, skipCarouselInit = false) {
    // תמיכה גם בתמונה בודדת וגם במערך תמונות
    const images = getProductImages(product);

    const card = document.createElement('div');
    card.className = 'product-card';
    // Product identity for the image-failure logger (so a broken image says which product)
    card.dataset.productId = product.id;
    card.dataset.productName = product.name || '';
    if (product.sku) card.dataset.productSku = product.sku;
    const favControl = product.outOfStock
        ? '<div class="out-of-stock-badge">אזל מהמלאי</div>'
        : `<button class="favorite-btn ${isFavorite ? 'active' : ''}" data-id="${product.id}">
            <svg viewBox="0 0 24 24">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
            </svg>
        </button>`;
    card.innerHTML = `
        <div class="product-image">
            <!-- הקרוסלה תיווצר כאן -->
        </div>
        ${productBadgesHtml(product)}
        ${favControl}
        <div class="product-info">
            <h3 class="product-name">${product.name}</h3>
            <p class="product-sku">מק"ט: ${product.sku || '-'}</p>
            ${CatalogLogic.showsType(product) ? `<p class="product-type">${product.type}</p>` : ''}
            <p class="product-price">${productPriceHtml(product)}</p>
        </div>
    `;

    // אתחול הקרוסלה - רק אם לא נדחה ל-batch init
    if (!skipCarouselInit) {
        requestAnimationFrame(() => {
            if (typeof productCarousel !== 'undefined') {
                productCarousel.initCardCarousel(card, images);
            }
        });
    }

    // לחיצה על הכרטיס פותחת את המודל
    card.addEventListener('click', (e) => {
        if (!e.target.closest('.favorite-btn') && !e.target.closest('.carousel-arrow')) {
            openProductModal(product);
        }
    });

    // כפתור מועדפים (לא קיים אם המוצר אזל מהמלאי)
    const favoriteBtn = card.querySelector('.favorite-btn');
    if (favoriteBtn) {
        favoriteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleFavorite(product.id, favoriteBtn, product);
        });
    }

    return card;
}

// ===== Colors Label Helper =====
function getProductColorsLabel(product, form) {
    // form: 'singular' = צבע/זכוכית, 'plural' = צבעים זמינים/זכוכיות זמינות, 'select' = בחר צבע/בחר זכוכית
    const label = product.colorsLabel || 'צבע';
    if (form === 'plural') return label === 'זכוכית' ? 'זכוכיות זמינות' : 'צבעים זמינים';
    if (form === 'select') return 'בחר ' + label + ':';
    return label;
}

// ===== Price display helpers =====
// info comes from CatalogLogic.getPriceInfo: { price, isFrom }
// priceHtml: product window and selection window ("החל מ-" as a small prefix).
// priceText: cards, favourites list and the WhatsApp message (plain text).
function priceHtml(info) {
    return (info.isFrom ? '<span class="price-prefix">החל מ-</span>' : '') + '₪' + formatPrice(info.price);
}

// Plain-text version for the WhatsApp message
function priceText(info) {
    return (info.isFrom ? 'החל מ-' : '') + '₪' + formatPrice(info.price);
}

// The size / colour currently marked in the product window (null when none)
function getModalSelection() {
    const sizeEl = document.querySelector('#modal-content .size-option.active');
    const colorEl = document.querySelector('#modal-content .color-option.active');
    return {
        size: sizeEl ? sizeEl.dataset.size : null,
        color: colorEl ? colorEl.dataset.color : null
    };
}

function updateModalPrice(product) {
    const priceEl = document.getElementById('modal-dynamic-price');
    if (!priceEl) return;
    const { size, color } = getModalSelection();
    const summaryEl = document.getElementById('modal-selection-summary');
    if (summaryEl) summaryEl.textContent = [size ? 'מידה ' + size : '', color || ''].filter(Boolean).join(' · ');
    if (product.hidePrice) return;

    const info = CatalogLogic.getPriceInfo(product, size, color);

    if (isDiscounted(product, info)) {
        priceEl.innerHTML = salePriceHtml(product, info, info.isFrom ? '<span class="price-prefix">החל מ-</span>' : '');
        return;
    }
    priceEl.innerHTML = priceHtml(info);
}

// Consistent price display everywhere: "1,234" (handles numbers and numeric strings)
function formatPrice(p) {
    return (Number(p) || 0).toLocaleString('he-IL');
}

// ===== Product Modal (עם תמיכה בקרוסלה ו-Lightbox) =====
function openProductModal(product) {
    const cat = categories.find(c => c.id === product.categoryId);
    const sub = subcategories.find(s => s.id === product.subcategoryId);
    const isFavorite = isProductInFavorites(product.id);

    // Analytics: which products get looked at (once per product per session)
    logEventOnce('view:' + product.id, 'product_view', {
        productId: product.id, productName: product.name,
        categoryId: product.categoryId, categoryName: cat ? cat.name : ''
    });
    
    // תמיכה גם בתמונה בודדת וגם במערך תמונות
    const images = getProductImages(product);
    // Merge-tool price-list leftovers are hidden from customers (js/catalog-logic.js)
    const description = CatalogLogic.cleanDescription(product.description);

    modalContent.innerHTML = `
        <div class="modal-product">
            <div class="modal-product-image" data-images='${JSON.stringify(images)}'>
                <!-- הקרוסלה תיווצר כאן -->
            </div>
            <div class="modal-product-info">
                <div class="modal-product-category">${cat ? cat.name : ''} ${sub ? '/ ' + sub.name : ''}</div>
                <h2 class="modal-product-name">${product.name}${isNewProduct(product) ? ' <span class="product-badge badge-new">חדש</span>' : ''}${hasActiveSale(product) ? ' <span class="product-badge badge-sale">מבצע</span>' : ''}</h2>
                <p class="modal-product-sku">מק"ט: ${product.sku || '-'}</p>
                ${CatalogLogic.showsType(product) ? `<p class="modal-product-type">${product.type}</p>` : ''}
                ${product.outOfStock ? '<p class="modal-out-of-stock">אזל מהמלאי — ניתן לפנות אלינו לבירור זמינות</p>' : ''}
                ${description ? `<p class="modal-product-description">${description}</p>` : ''}

                ${product.sizes && product.sizes.length > 0 ? `
                    <div class="modal-product-sizes">
                        <strong>מידות זמינות:</strong>
                        <div class="size-options" id="modal-size-options"></div>
                    </div>
                ` : ''}

                ${product.colors && product.colors.length > 0 ? `
                    <div class="modal-product-colors">
                        <strong>${getProductColorsLabel(product, 'plural')}:</strong>
                        <div class="color-options" id="modal-color-options"></div>
                    </div>
                ` : ''}
                
            </div>
        </div>
        <div class="modal-buybar">
            <div class="modal-buybar-price">
                <div class="modal-product-price" id="modal-dynamic-price">
                    ${product.hidePrice ? productPriceHtml(product) : ''}
                </div>
                <div class="modal-selection-summary" id="modal-selection-summary"></div>
            </div>
            ${product.outOfStock
                ? '<button class="modal-favorite-btn" disabled style="opacity:0.6;cursor:not-allowed;">אזל מהמלאי</button>'
                : `<button class="modal-favorite-btn ${modalFavoriteIsRemove(product.id) ? 'active' : ''}" data-id="${product.id}">
                <svg viewBox="0 0 24 24">
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                </svg>
                <span class="modal-favorite-label">${modalFavoriteLabel(product.id)}</span>
            </button>`}
        </div>
    `;
    
    // אתחול קרוסלה במודל
    setTimeout(() => {
        if (typeof productCarousel !== 'undefined') {
            const modalElement = modalContent.querySelector('.modal-product');
            productCarousel.initModalCarousel(modalElement, images);
        }
        
        // הוספת אירוע לחיצה על התמונה לפתיחת Lightbox
        const modalImageContainer = modalContent.querySelector('.modal-product-image');
        if (modalImageContainer) {
            modalImageContainer.style.cursor = 'zoom-in';
            modalImageContainer.addEventListener('click', (e) => {
                // לא לפתוח lightbox אם לחצו על חצים
                if (e.target.closest('.modal-carousel-arrow') || e.target.closest('.modal-carousel-dot')) {
                    return;
                }
                
                // מציאת האינדקס הנוכחי של התמונה
                let currentIndex = 0;
                const activeDot = modalImageContainer.querySelector('.modal-carousel-dot.active');
                if (activeDot) {
                    currentIndex = parseInt(activeDot.dataset.index) || 0;
                }
                
                openLightbox(images, currentIndex);
            });
        }
    }, 10);
    
    // Size / colour tags. Every tag is selectable and shows the selected look, with or
    // without a price of its own. Values go in through textContent / dataset (quotes-safe).
    // A dimension with a single value is selected from the start.
    const autoSelection = CatalogLogic.getAutoSelection(product);
    const fillModalOptions = (containerId, values, className, datasetKey, priced, autoValue) => {
        const container = document.getElementById(containerId);
        if (!container) return;
        values.forEach(value => {
            const tag = document.createElement('span');
            tag.className = className + (priced(value) ? ' has-price' : '');
            tag.dataset[datasetKey] = value;
            tag.textContent = value;
            if (value === autoValue) tag.classList.add('active');
            tag.addEventListener('click', () => {
                container.querySelectorAll('.' + className).forEach(o => o.classList.remove('active'));
                tag.classList.add('active');
                updateModalPrice(product);
            });
            container.appendChild(tag);
        });
    };
    fillModalOptions('modal-size-options', product.sizes || [], 'size-option', 'size',
        s => (product.sizesPrices || []).some(sp => sp.size === s) || (product.variantPrices || []).some(v => v.size === s),
        autoSelection.size);
    fillModalOptions('modal-color-options', product.colors || [], 'color-option', 'color',
        c => (product.colorsPrices || []).some(cp => cp.color === c) || (product.variantPrices || []).some(v => v.color === c),
        autoSelection.color);
    updateModalPrice(product); // the one place that draws the price of this window

    // כפתור מועדפים במודל (מושבת אם המוצר אזל מהמלאי)
    const modalFavBtn = modalContent.querySelector('.modal-favorite-btn');
    if (modalFavBtn && !product.outOfStock) modalFavBtn.addEventListener('click', () => {
        // The product can be deleted or hidden in the admin panel while this window is open
        const live = products.find(p => p.id === product.id);
        if (!live || live.hidden) {
            closeProductModal();
            return;
        }
        // Nothing to choose and already listed: the button is a plain remove
        if (!hasRealChoice(product) && isProductInFavorites(product.id)) {
            removeAllFavoritesOf(product.id);
            return;
        }
        const { size, color } = getModalSelection();
        if (CatalogLogic.isSelectionComplete(product, size, color)) {
            // Everything is already chosen here - add at once, no second window
            addToFavorites(product.id, size, color, null);
            showAddedToFavoritesAnimation(closeProductModalIfOpen);
            return;
        }
        // Something is still missing: the selection window opens with what was chosen so far
        openSelectionModal(product, modalFavBtn, { size, color });
    });
    
    productModal.classList.add('active');
    // Lock body scroll - improved for mobile
    document.body.dataset.scrollY = window.scrollY;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${document.body.dataset.scrollY}px`; // the saved value: after "fixed" the page's own scroll reads 0
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';
}

function closeProductModal() {
    productModal.classList.remove('active');
    // Restore body scroll - scrollTo BEFORE removing fixed to prevent jump
    const scrollY = parseInt(document.body.dataset.scrollY || '0');
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    document.body.style.overflow = '';
    window.scrollTo({ top: scrollY, behavior: 'instant' });
}

// ===== Event Listeners =====
function setupEventListeners() {
    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', handleNavClick);
    });
    setupSearch();
    
    backToCategories.addEventListener('click', () => {
        showCategoriesView();
        pushHistoryState('categories');
        jumpToTop();
    });
    
    // כפתור חזרה בדף המוצרים
    const productsBackBtn = document.getElementById('products-back-btn');
    if (productsBackBtn) {
        productsBackBtn.addEventListener('click', () => {
            // בדיקה אם יש תתי-קטגוריות לקטגוריה הנוכחית
            const subs = subcategories.filter(s => s.categoryId === currentCategoryId);
            if (subs.length > 0) {
                // חזרה לתתי-קטגוריות
                showSubcategories(currentCategoryId, subs);
            } else {
                // חזרה לקטגוריות הראשיות
                showCategoriesView();
                pushHistoryState('categories');
                jumpToTop();
            }
        });
    }
    
    favoritesBtn.addEventListener('click', openFavoritesPanel);
    closePanel.addEventListener('click', closeFavoritesPanel);
    overlay.addEventListener('click', closeFavoritesPanel);
    btnClear.addEventListener('click', clearFavorites);
    btnWhatsapp.addEventListener('click', sendToWhatsApp);

    // Lead form ("נחזור אליכם") entry points + homepage view-all button
    const leadOpenBtn = document.getElementById('lead-open-btn');
    if (leadOpenBtn) leadOpenBtn.addEventListener('click', () => openLeadModal(false));
    const leadFromCartBtn = document.getElementById('lead-from-cart');
    if (leadFromCartBtn) leadFromCartBtn.addEventListener('click', () => openLeadModal(true));
    const leadModalEl = document.getElementById('lead-modal');
    if (leadModalEl) {
        leadModalEl.addEventListener('click', (e) => {
            if (e.target === leadModalEl) closeLeadModal();
        });
    }
    const leadCloseBtn = document.getElementById('lead-modal-close');
    if (leadCloseBtn) leadCloseBtn.addEventListener('click', closeLeadModal);
    const leadSuccessCloseBtn = document.getElementById('lead-success-close');
    if (leadSuccessCloseBtn) leadSuccessCloseBtn.addEventListener('click', closeLeadModal);
    // A real form: the send button and Enter in a field both arrive here
    const leadForm = document.getElementById('lead-form');
    if (leadForm) leadForm.addEventListener('submit', (e) => {
        e.preventDefault();
        submitLeadForm();
    });
    const viewAllBtn = document.getElementById('view-all-btn');
    if (viewAllBtn) viewAllBtn.addEventListener('click', () => showProducts(null, null));

    mobileMenuBtn.addEventListener('click', toggleMobileMenu);
    const menuBackdrop = document.getElementById('menu-backdrop');
    if (menuBackdrop) menuBackdrop.addEventListener('click', closeMobileMenu);
    // Keyboard: when Tab takes the cursor out of the open menu, the menu closes instead of
    // staying open over a page the cursor is already walking through
    mobileNav.addEventListener('focusout', (e) => {
        const next = e.relatedTarget;
        if (mobileNav.classList.contains('active') && next && !mobileNav.contains(next) && next !== mobileMenuBtn) closeMobileMenu();
    });
    // Shift+Tab from the first row goes back to the button that opened the menu (the rows
    // come after the whole top bar in the page, so the step back would land on the logo)
    mobileNav.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && e.shiftKey && document.activeElement === mobileNav.querySelector('.nav-link')) {
            e.preventDefault();
            mobileMenuBtn.focus();
        }
    });

    // Bottom tab bar (the fourth tab is the "my list" button, wired above)
    const tabHome = document.getElementById('tab-home');
    if (tabHome) tabHome.addEventListener('click', () => {
        closeMobileMenu();
        goHome();
        jumpToTop();
    });
    const tabCategories = document.getElementById('tab-categories');
    if (tabCategories) tabCategories.addEventListener('click', () => {
        closeMobileMenu();
        goHome();
        jumpScroll(() => categoriesSection.scrollIntoView({ block: 'start', behavior: 'instant' }));
    });
    const tabSearch = document.getElementById('tab-search');
    if (tabSearch) tabSearch.addEventListener('click', focusSearchField);
    const headerSearchBtn = document.getElementById('header-search-btn');
    if (headerSearchBtn) headerSearchBtn.addEventListener('click', focusSearchField);
    
    modalClose.addEventListener('click', closeProductModal);
    productModal.addEventListener('click', (e) => {
        if (e.target === productModal) closeProductModal();
    });

    // Escape key closes modals (priority: lightbox > selection modal > product modal > favorites)
    // When the lightbox is open its own handler (createLightbox) closes it - one Escape,
    // one layer. Without this check a single Escape closed the product modal underneath too.
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const lightboxEl = document.getElementById('image-lightbox');
        if (lightboxEl && lightboxEl.classList.contains('active')) return;
        // (an open accessibility panel takes this key press for itself: js/accessibility-widget.js)
        const leadModal = document.getElementById('lead-modal');
        if (leadModal && leadModal.classList.contains('active')) {
            closeLeadModal();
            return;
        }
        const selectionModal = document.getElementById('selection-modal');
        if (selectionModal && selectionModal.classList.contains('active')) {
            closeSelectionModal();
        } else if (productModal.classList.contains('active')) {
            closeProductModal();
        } else if (favoritesPanel.classList.contains('active')) {
            closeFavoritesPanel();
        } else if (mobileNav.classList.contains('active')) {
            const cursorInside = mobileNav.contains(document.activeElement);
            closeMobileMenu();
            if (cursorInside) mobileMenuBtn.focus(); // the cursor is not left on a row that is gone
        }
    });
}

// ===== Handle Navigation Click =====
function handleNavClick(e) {
    e.preventDefault();
    const categoryId = e.target.dataset.category;
    
    closeMobileMenu();
    
    if (categoryId === 'all') {
        showCategoriesView();
        pushHistoryState('categories');
        jumpToTop();
    } else {
        handleCategoryClick(categoryId);
    }
}

// ===== Set Active Navigation =====
function setActiveNav(categoryId) {
    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.toggle('active', link.dataset.category === categoryId);
    });
}

// ===== Favorites Functions =====
function updateFavoritesCount() {
    // Hidden / deleted products are not counted and not listed
    const visibleCount = getVisibleFavorites().length;
    favoritesCountEl.textContent = visibleCount;
    favoritesBtn.classList.toggle('has-items', visibleCount > 0);
    favoritesBtn.setAttribute('aria-label', visibleCount > 0 ? `הרשימה שלי, ${visibleCount} מוצרים` : 'הרשימה שלי');

    if (visibleCount === 0) {
        favoritesEmpty.style.display = 'flex';
        favoritesList.style.display = 'none';
    } else {
        favoritesEmpty.style.display = 'none';
        favoritesList.style.display = 'block';
    }
}

function openFavoritesPanel() {
    renderFavoritesList();
    favoritesPanel.classList.add('active');
    overlay.classList.add('active');
    // The list sits at the end of the page and its button at the start: without this a
    // keyboard user would have to Tab through the whole page behind the list to reach it
    closePanel.focus({ preventScroll: true });
    // Lock body scroll - improved for mobile
    document.body.dataset.scrollY = window.scrollY;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${document.body.dataset.scrollY}px`; // the saved value: after "fixed" the page's own scroll reads 0
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';
}

function closeFavoritesPanel() {
    // the cursor was inside the list: it returns to the button that opens the list
    const cursorInside = favoritesPanel.contains(document.activeElement);
    favoritesPanel.classList.remove('active');
    overlay.classList.remove('active');
    if (cursorInside) favoritesBtn.focus({ preventScroll: true });
    // Restore body scroll
    const scrollY = document.body.dataset.scrollY || '0';
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    document.body.style.overflow = '';
    window.scrollTo({ top: parseInt(scrollY), behavior: 'instant' });
}

function renderFavoritesList() {
    favoritesList.innerHTML = '';

    let total = 0;
    let hasPricedItems = false;

    getVisibleFavorites().forEach(fav => {
        const product = products.find(p => p.id === fav.id);

        const qty = Math.max(1, parseInt(fav.quantity) || 1);

        // תמיכה בתמונה הראשונה מהמערך
        const firstImage = getProductImages(product)[0];

        // Build selection info
        let selectionInfo = '';
        let selectionText = '';
        if (fav.selectedSize || fav.selectedColor) {
            const parts = [];
            if (fav.selectedSize) parts.push(`מידה: ${fav.selectedSize}`);
            if (fav.selectedColor) parts.push(`${getProductColorsLabel(product, 'singular')}: ${fav.selectedColor}`);
            selectionText = parts.join(' | ');
            selectionInfo = '<div class="favorite-item-selection"></div>'; // filled as text below
        }

        const priceInfo = CatalogLogic.getPriceInfo(product, fav.selectedSize, fav.selectedColor);
        if (!product.hidePrice) {
            total += (Number(priceInfo.price) || 0) * qty;
            hasPricedItems = true;
        }

        const item = document.createElement('div');
        item.className = 'favorite-item';
        item.innerHTML = `
            <div class="favorite-item-image">
                <img src="${firstImage}" alt="${product.name}" onerror="this.onerror=null;this.src='images/placeholder.svg'">
            </div>
            <div class="favorite-item-info">
                <div class="favorite-item-name">${product.name}</div>
                <div class="favorite-item-sku">מק"ט: ${product.sku || '-'}</div>
                ${selectionInfo}
                <div class="favorite-item-price">${product.hidePrice ? '<span class="quote-text">קבל הצעת מחיר</span>' : priceText(priceInfo)}</div>
                <div class="favorite-item-qty">
                    <button type="button" class="qty-btn qty-minus" aria-label="הפחת כמות">−</button>
                    <span class="qty-value">${qty}</span>
                    <button type="button" class="qty-btn qty-plus" aria-label="הוסף כמות">+</button>
                </div>
            </div>
            <button class="favorite-item-remove" data-id="${product.id}" aria-label="הסר מהמועדפים">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>
        `;

        const selectionEl = item.querySelector('.favorite-item-selection');
        if (selectionEl) selectionEl.textContent = selectionText;

        item.querySelector('.favorite-item-remove').addEventListener('click', () => {
            removeFavoriteEntry(fav.id, fav.selectedSize, fav.selectedColor);
        });
        item.querySelector('.qty-minus').addEventListener('click', () => changeFavoriteQty(fav.id, fav.selectedSize, fav.selectedColor, -1));
        item.querySelector('.qty-plus').addEventListener('click', () => changeFavoriteQty(fav.id, fav.selectedSize, fav.selectedColor, 1));

        favoritesList.appendChild(item);
    });

    // Total estimate line (only when there are priced items)
    if (hasPricedItems) {
        const totalEl = document.createElement('div');
        totalEl.className = 'favorites-total';
        totalEl.innerHTML = `<span>הערכת סה"כ:</span> <strong>₪${formatPrice(total)}</strong>`;
        favoritesList.appendChild(totalEl);
    }

    updateFavoritesCount();
}

// Change quantity of a favorite entry (min 1). Removing is via the × button.
function changeFavoriteQty(productId, selectedSize, selectedColor, delta) {
    const fav = findFavoriteEntry(productId, selectedSize, selectedColor);
    if (!fav) return;
    fav.quantity = Math.max(1, (parseInt(fav.quantity) || 1) + delta);
    safeSetStorage('glasseria_favorites', JSON.stringify(favorites));
    renderFavoritesList();
}

// Short message inside the favourites panel (instead of a browser alert)
let _favoritesMessageTimer = null;
function showFavoritesMessage(text) {
    const el = document.getElementById('favorites-message');
    if (!el) return;
    el.textContent = text;
    el.style.display = 'block';
    if (_favoritesMessageTimer) clearTimeout(_favoritesMessageTimer);
    _favoritesMessageTimer = setTimeout(() => { el.style.display = 'none'; }, 4000);
}

function clearFavorites() {
    favorites = [];
    safeSetStorage('glasseria_favorites', JSON.stringify(favorites));
    
    document.querySelectorAll('.favorite-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    renderFavoritesList();
}

// Safe accessors for the persisted session/device ids (guard if logger failed to load)
function getSessionId() {
    try { return (typeof GlasseriaLogger !== 'undefined' && GlasseriaLogger.getSessionId()) || ''; }
    catch (e) { return ''; }
}
function getDeviceId() {
    try { return (typeof GlasseriaLogger !== 'undefined' && GlasseriaLogger.getDeviceId()) || ''; }
    catch (e) { return ''; }
}

// Per-session dedup so browsing doesn't flood the events collection
const _loggedEventKeys = new Set();
function logEventOnce(key, type, ctx) {
    if (_loggedEventKeys.has(key)) return;
    _loggedEventKeys.add(key);
    logEvent(type, ctx);
}

// Fire-and-forget analytics event. Never blocks the UI; matches the hardened
// glasseria_events rule shape exactly (createdAt = serverTimestamp).
function logEvent(type, ctx = {}) {
    try {
        if (typeof eventsCollection === 'undefined') return;
        const doc = {
            type: String(type).slice(0, 40),
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            sessionId: getSessionId(),
            deviceId: getDeviceId()
        };
        if (ctx.productId) doc.productId = String(ctx.productId);
        if (ctx.productName) doc.productName = String(ctx.productName).slice(0, 300);
        if (ctx.categoryId) doc.categoryId = String(ctx.categoryId);
        if (ctx.categoryName) doc.categoryName = String(ctx.categoryName).slice(0, 300);
        if (typeof ctx.value === 'number') doc.value = ctx.value;
        eventsCollection.add(doc).catch(() => {});
    } catch (e) { /* analytics must never break the site */ }
}

function sendToWhatsApp() {
    if (favorites.length === 0) {
        showFavoritesMessage('נא לבחור מוצרים לפני שליחה');
        return;
    }

    let message = 'שלום, אני מעוניין במוצרים הבאים:\n\n';
    const items = [];
    let totalValue = 0;

    let lineNo = 0;
    favorites.forEach((fav) => {
        const product = products.find(p => p.id === fav.id);
        // Skip deleted or hidden products so they don't appear in the quote
        if (!product || product.hidden) return;
        lineNo++;

        const qty = Math.max(1, parseInt(fav.quantity) || 1);
        const cat = categories.find(c => c.id === product.categoryId);
        message += `${lineNo}. ${product.name}${qty > 1 ? ` ×${qty}` : ''}\n`;
        message += `   מק"ט: ${product.sku || '-'}\n`;
        if (cat) message += `   קטגוריה: ${cat.name}\n`;

        // Add selected size and color
        if (fav.selectedSize) {
            message += `   מידה: ${fav.selectedSize}\n`;
        }
        if (fav.selectedColor) {
            message += `   ${getProductColorsLabel(product, 'singular')}: ${fav.selectedColor}\n`;
        }

        let itemPrice = 0;
        if (product.hidePrice) {
            message += `   מחיר: קבל הצעת מחיר\n\n`;
        } else {
            const priceInfo = CatalogLogic.getPriceInfo(product, fav.selectedSize, fav.selectedColor);
            itemPrice = priceInfo.price;
            totalValue += (Number(itemPrice) || 0) * qty;
            const lineTotal = (Number(itemPrice) || 0) * qty;
            message += `   מחיר: ${priceText(priceInfo)}${qty > 1 ? ` (סה"כ ₪${formatPrice(lineTotal)})` : ''}\n\n`;
        }

        items.push({
            name: product.name || '',
            sku: product.sku || '',
            size: fav.selectedSize || '',
            color: fav.selectedColor || '',
            price: product.hidePrice ? null : (Number(itemPrice) || 0),
            quantity: qty
        });
    });

    if (items.length === 0) {
        showFavoritesMessage('נא לבחור מוצרים לפני שליחה');
        return;
    }

    // Estimated total (only if there was at least one priced item)
    if (totalValue > 0) {
        message += `הערכת סה"כ: ₪${formatPrice(totalValue)}\n\n`;
    }

    // Customer-details template - saves the first back-and-forth when quoting
    message += 'כדי לזרז את ההצעה, אשמח למלא:\n';
    message += 'שם: \n';
    message += 'עיר: \n';
    message += 'מתי הפרויקט: \n\n';
    message += 'תודה!';

    const encodedMessage = encodeURIComponent(message);
    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodedMessage}`;

    // Open WhatsApp first - the send must never be blocked by logging
    window.open(whatsappUrl, '_blank');

    // Record the inquiry for the business (fire-and-forget). Shape matches the
    // hardened glasseria_inquiries rule.
    try {
        if (typeof inquiriesCollection !== 'undefined') {
            // Cap items to satisfy the hardened rule (items.size() <= 200) even for an
            // unrealistically large favorites list
            const cappedItems = items.slice(0, 200);
            inquiriesCollection.add({
                items: cappedItems,
                itemCount: cappedItems.length,
                totalValue,
                status: 'new',
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                sessionId: getSessionId(),
                deviceId: getDeviceId(),
                page: 'catalog'
            }).catch(() => {});
        }
    } catch (e) { /* inquiry logging must never break the send */ }

    logEvent('whatsapp_send', { value: items.length });
}

// ===== Lead Form ("נחזור אליכם") =====
function openLeadModal(fromCart) {
    const modal = document.getElementById('lead-modal');
    if (!modal) return;
    // Attach the cart only if it would actually contribute items (hidden/deleted
    // products are dropped by buildLeadItems - don't promise an empty attachment)
    leadFromCart = !!fromCart && buildLeadItems().items.length > 0;

    const cartNote = document.getElementById('lead-cart-note');
    if (cartNote) cartNote.style.display = leadFromCart ? 'block' : 'none';
    const errEl = document.getElementById('lead-error');
    if (errEl) errEl.style.display = 'none';
    const formView = document.getElementById('lead-form-view');
    const successView = document.getElementById('lead-success-view');
    if (formView) formView.style.display = 'block';
    if (successView) successView.style.display = 'none';

    if (!leadOpenedAt) leadOpenedAt = Date.now();
    modal.classList.add('active');
    // Always start at the top (on a low screen the form scrolls, and it kept its last position)
    const leadBox = modal.querySelector('.lead-modal');
    if (leadBox) leadBox.scrollTop = 0;
    // Lock body scroll - only if another layer (favorites panel/modal) doesn't already
    // own the lock; stomping it would lose the user's real scroll position
    if (document.body.style.position !== 'fixed') {
        document.body.dataset.scrollY = window.scrollY;
        document.body.style.position = 'fixed';
        document.body.style.top = `-${document.body.dataset.scrollY}px`; // the saved value: after "fixed" the page's own scroll reads 0
        document.body.style.width = '100%';
        document.body.style.overflow = 'hidden';
    }
    const nameInput = document.getElementById('lead-name');
    if (nameInput) setTimeout(() => nameInput.focus(), 50);
}

function closeLeadModal() {
    const modal = document.getElementById('lead-modal');
    if (modal) modal.classList.remove('active');
    // Restore body scroll - unless another open layer still owns the lock
    const selectionModal = document.getElementById('selection-modal');
    const otherLockActive =
        (productModal && productModal.classList.contains('active')) ||
        (favoritesPanel && favoritesPanel.classList.contains('active')) ||
        (selectionModal && selectionModal.classList.contains('active'));
    if (!otherLockActive) {
        const scrollY = document.body.dataset.scrollY || '0';
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.width = '';
        document.body.style.overflow = '';
        window.scrollTo({ top: parseInt(scrollY), behavior: 'instant' });
    }
}

// Same item shape sendToWhatsApp saves, reused when a lead attaches the cart
function buildLeadItems() {
    const items = [];
    let totalValue = 0;
    favorites.forEach((fav) => {
        const product = products.find(p => p.id === fav.id);
        if (!product || product.hidden) return;
        const qty = Math.max(1, parseInt(fav.quantity) || 1);
        let itemPrice = 0;
        if (!product.hidePrice) {
            itemPrice = CatalogLogic.getPriceInfo(product, fav.selectedSize, fav.selectedColor).price;
            totalValue += (Number(itemPrice) || 0) * qty;
        }
        items.push({
            name: product.name || '',
            sku: product.sku || '',
            size: fav.selectedSize || '',
            color: fav.selectedColor || '',
            price: product.hidePrice ? null : (Number(itemPrice) || 0),
            quantity: qty
        });
    });
    return { items: items.slice(0, 200), totalValue };
}

function showLeadSuccess(name) {
    const formView = document.getElementById('lead-form-view');
    const successView = document.getElementById('lead-success-view');
    const title = document.getElementById('lead-success-title');
    if (title) title.textContent = name ? `תודה ${name}!` : 'תודה!';
    if (formView) formView.style.display = 'none';
    if (successView) successView.style.display = 'block';
    // Clear the form for a possible next use
    const nameInput = document.getElementById('lead-name');
    const phoneInput = document.getElementById('lead-phone');
    const noteInput = document.getElementById('lead-note');
    if (nameInput) nameInput.value = '';
    if (phoneInput) phoneInput.value = '';
    if (noteInput) noteInput.value = '';
    // The next inquiry from this page starts clean: empty trap field, fresh clock
    const trapInput = document.getElementById('lead-f7');
    if (trapInput) trapInput.value = '';
    leadOpenedAt = 0;
}

// withPhone: the message ends with the shop's phone number as a link that dials on tap
function showLeadError(message, withPhone) {
    const errEl = document.getElementById('lead-error');
    if (!errEl) return;
    errEl.textContent = message;
    if (withPhone) {
        const link = document.createElement('a');
        link.href = telHref(contactPhone);
        link.textContent = contactPhone;
        errEl.appendChild(link);
    }
    errEl.style.display = 'block';
}

async function submitLeadForm() {
    const btn = document.getElementById('lead-submit-btn');
    if (btn && btn.disabled) return; // already sending (double tap / Enter twice)
    const name = (document.getElementById('lead-name')?.value || '').trim();
    const phoneRaw = (document.getElementById('lead-phone')?.value || '').trim();
    const note = (document.getElementById('lead-note')?.value || '').trim();
    // Hidden trap field + time since the form opened. A suspected robot is NOT dropped:
    // the inquiry is saved with a mark, so a real customer caught by mistake is not lost.
    const honeypot = document.getElementById('lead-f7')?.value || '';
    const suspect = CatalogLogic.isSuspectLead(honeypot, Date.now() - leadOpenedAt);
    const errEl = document.getElementById('lead-error');
    if (errEl) errEl.style.display = 'none';

    if (!name) {
        showLeadError('נא למלא שם');
        return;
    }
    // Local digits; +972 / 00972 prefixes are accepted
    const phoneDigits = CatalogLogic.normalizePhone(phoneRaw);
    if (!phoneDigits) {
        showLeadError('נא למלא מספר טלפון תקין (למשל 050-1234567)');
        return;
    }

    if (btn) { btn.disabled = true; btn.textContent = 'שולח...'; }
    try {
        if (typeof inquiriesCollection === 'undefined') throw new Error('db-unavailable');
        const { items, totalValue } = leadFromCart ? buildLeadItems() : { items: [], totalValue: 0 };
        const doc = {
            items: items,
            itemCount: items.length,
            totalValue: totalValue,
            status: 'new',
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            sessionId: getSessionId(),
            deviceId: getDeviceId(),
            page: 'catalog',
            customerName: name.slice(0, 200),
            customerPhone: phoneDigits.slice(0, 30),
            source: 'form'
        };
        const markedNote = CatalogLogic.markSuspectNote(note, suspect);
        if (markedNote) doc.customerNote = markedNote;
        // Offline/blocked Firestore keeps add() pending forever - race an 8s timeout so
        // the user always reaches the phone-number fallback instead of a stuck button
        const addPromise = inquiriesCollection.add(doc);
        // If the timeout wins, a late add() rejection must not surface as a global
        // unhandledrejection (the logger forwards those into the admin error log)
        addPromise.catch(() => {});
        await Promise.race([
            addPromise,
            new Promise((resolve, reject) => setTimeout(() => reject(new Error('lead-timeout')), 8000))
        ]);
        showLeadSuccess(name);
        try { logEvent('lead_submit', { value: items.length }); } catch (e) { /* non-blocking */ }
    } catch (e) {
        showLeadError('לא הצלחנו לשמור את הפנייה כרגע — אפשר פשוט להתקשר: ', true);
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'שלחו לי'; }
    }
}

// ===== Mobile Menu =====
function toggleMobileMenu() {
    const open = !mobileNav.classList.contains('active');
    mobileMenuBtn.classList.toggle('active', open);
    mobileNav.classList.toggle('active', open);
    mobileMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
        mobileNav.scrollTop = 0;
        // The cursor moves into the menu: its rows come later in the page than the rest of
        // the top bar, so a keyboard would otherwise walk the whole bar before reaching them
        const firstRow = mobileNav.querySelector('.nav-link');
        if (firstRow) firstRow.focus({ preventScroll: true });
    }
}

function closeMobileMenu() {
    mobileMenuBtn.classList.remove('active');
    mobileNav.classList.remove('active');
    mobileMenuBtn.setAttribute('aria-expanded', 'false');
}

// ===== Welcome Popup (פעם אחת בסשן בלבד) =====
function setupWelcomePopup() {
    const welcomePopup = document.getElementById('welcome-popup');
    const welcomeCloseBtn = document.getElementById('welcome-close');
    const dontShowAgain = document.getElementById('dont-show-again');
    
    // הפופאפ יופיע אחרי שהספלאש נעלם (3.2s + 0.5s)
    if (!safeGetStorage('glasseria_welcome_dismissed') && !safeGetStorage('glasseria_welcome_shown', true)) {
        setTimeout(() => {
            // Never open over the search field while the visitor is typing in it
            // (it will be offered again on the next visit)
            const searchInput = document.getElementById('site-search-input');
            if (searchInput && document.activeElement === searchInput) return;
            welcomePopup.classList.add('active');
            safeSetStorage('glasseria_welcome_shown', 'true', true);
        }, 3700);
    }
    
    welcomeCloseBtn.addEventListener('click', () => {
        // אם המשתמש סימן "אל תציג שוב" - שומר ב-localStorage לצמיתות
        if (dontShowAgain.checked) {
            safeSetStorage('glasseria_welcome_dismissed', 'true');
        }
        welcomePopup.classList.remove('active');
    });

    welcomePopup.addEventListener('click', (e) => {
        if (e.target === welcomePopup) {
            if (dontShowAgain.checked) {
                safeSetStorage('glasseria_welcome_dismissed', 'true');
            }
            welcomePopup.classList.remove('active');
        }
    });
}
