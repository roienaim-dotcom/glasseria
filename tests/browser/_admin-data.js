// A small made-up catalogue for the admin panel checks (no real customer, no real inquiry).
// It holds one of every kind of thing the panel has to draw: a product on sale, a hidden one,
// one out of stock, one without a price, sizes and colours with their own prices, inquiries in
// every status and from both sources, log lines of every level.
const HOUR = 60 * 60 * 1000;

function build(now = Date.now()) {
    const at = (hoursAgo) => { const ms = now - hoursAgo * HOUR; return { seconds: Math.floor(ms / 1000), nanoseconds: 0 }; };
    const image = '../images/logo.png';
    // pictures "in storage": the panel deletes a file from storage only when its address has
    // the shape of a real one. One of them is shared by two products.
    const stored = (name) => 'https://mock.storage.invalid/v0/b/mock/o/' + encodeURIComponent('glasseria/products/' + name) + '?alt=media';
    const shared = stored('shared.webp');

    const categories = [
        { id: 'cat-cabinets', name: 'ארונות אמבטיה', order: 0, image },
        { id: 'cat-showers', name: 'מקלחונים', order: 1, image },
        { id: 'cat-taps', name: 'ברזים', order: 2, image: '' }
    ];
    const subcategories = [
        { id: 'sub-front', categoryId: 'cat-showers', name: 'מקלחוני חזית', order: 0, image },
        { id: 'sub-corner', categoryId: 'cat-showers', name: 'מקלחונים פינתיים', order: 1, image: '' },
        { id: 'sub-kitchen', categoryId: 'cat-taps', name: 'ברזי מטבח', order: 0, image }
    ];
    const products = [
        { id: 'p-malibu', name: 'ארון אמבטיה מאליבו לבן', sku: 'MALIBU', type: 'MALIBU', price: 1250, categoryId: 'cat-cabinets', subcategoryId: '', order: 0, image, images: [image, image],
            description: 'ארון מוגן מים\nכיור חרס אינטגרלי', sizes: ['60', '80', '100'], colors: ['לבן'], colorsLabel: 'צבע',
            sizesPrices: [{ size: '60', price: 1250 }, { size: '80', price: 1450 }, { size: '100', price: 1650 }], createdAt: at(24 * 200) },
        { id: 'p-lotus', name: 'ארון אמבטיה לוטוס לבן', sku: 'LOTUS', type: 'LOTUS', price: 850, salePrice: 720, categoryId: 'cat-cabinets', subcategoryId: '', order: 1, image, images: [image],
            sizes: ['60', '80'], colors: ['לבן', 'אפור'], colorsLabel: 'צבע',
            variantPrices: [{ size: '60', color: 'לבן', price: 850 }, { size: '80', color: 'אפור', price: 990 }], createdAt: at(24 * 180) },
        { id: 'p-corner', name: 'מקלחון פינתי', sku: 'PR405B', type: 'פינתי', price: 850, categoryId: 'cat-showers', subcategoryId: 'sub-corner', order: 2, image: stored('corner-1.webp'), images: [stored('corner-1.webp'), stored('corner-2.webp')],
            sizes: ['76-79', '86-89'], colors: ['שקוף', 'גרניט'], colorsLabel: 'זכוכית', colorsPrices: [{ color: 'גרניט', price: 950 }], createdAt: at(24 * 150) },
        { id: 'p-front', name: 'מקלחון חזית הזזה קבוע ודלת/2 קבועים 2 דלתות STRAIGHT', sku: 'STRAIGHT', type: 'STRAIGHT', price: 0, hidePrice: true, categoryId: 'cat-showers', subcategoryId: 'sub-front', order: 3, image, images: [image], createdAt: at(24 * 120) },
        { id: 'p-hidden', name: 'מקלחון פינתי הרמוניקה', sku: '87M-1228-060-39-PR409B', type: '', price: 1150, hidden: true, categoryId: 'cat-showers', subcategoryId: 'sub-corner', order: 4, image, images: [image], createdAt: at(24 * 100) },
        { id: 'p-out', name: 'ברז מטבח נשלף Zeus', sku: 'ZEUS', type: 'ZEUS', price: 480, outOfStock: true, categoryId: 'cat-taps', subcategoryId: 'sub-kitchen', order: 5, image, images: [image], colors: ['שחור', 'ניקל'], colorsLabel: 'צבע', createdAt: at(24 * 60) },
        { id: 'p-life', name: 'ברז מטבח נשלף Life', sku: 'LIFE', type: 'LIFE', price: 400, categoryId: 'cat-taps', subcategoryId: 'sub-kitchen', order: 6, image: shared, images: [shared], createdAt: at(24 * 3) },
        { id: 'p-nocat', name: 'מוצר בלי תת-קטגוריה', sku: '', type: '', price: 99.5, categoryId: 'cat-taps', subcategoryId: '', order: 7, image: stored('nocat-own.webp'), images: [stored('nocat-own.webp'), shared], createdAt: at(24 * 2) }
    ];
    const inquiries = [
        { id: 'inq-new-wa', status: 'new', createdAt: at(2), page: 'catalog', sessionId: 's1', deviceId: 'd1', itemCount: 2, totalValue: 2500,
            items: [{ name: 'מקלחון פינתי', sku: 'PR405B', size: '76-79', color: 'שקוף', price: 850, quantity: 1 }, { name: 'ארון אמבטיה מאליבו לבן', sku: 'MALIBU', size: '100', color: 'לבן', price: 1650, quantity: 1 }] },
        { id: 'inq-new-form', status: 'new', source: 'form', createdAt: at(5), page: 'catalog', sessionId: 's2', deviceId: 'd2', itemCount: 0, totalValue: 0, items: [],
            customerName: 'לקוחה לדוגמה', customerPhone: '0501234567', customerNote: 'אשמח שתחזרו אליי אחרי 16:00' },
        { id: 'inq-handled', status: 'handled', source: 'form', createdAt: at(30), page: 'catalog', sessionId: 's3', deviceId: 'd3', itemCount: 1, totalValue: 480, notes: 'חזרתי אליו. מגיע ביום חמישי',
            items: [{ name: 'ברז מטבח נשלף Zeus', sku: 'ZEUS', size: '', color: 'שחור', price: 480, quantity: 1 }], customerName: 'לקוח לדוגמה', customerPhone: '0521234567' },
        { id: 'inq-closed', status: 'closed', createdAt: at(24 * 6), page: 'catalog', sessionId: 's4', deviceId: 'd1', itemCount: 1, totalValue: 0,
            items: [{ name: 'מקלחון חזית הזזה קבוע ודלת/2 קבועים 2 דלתות STRAIGHT', sku: 'STRAIGHT', size: '', color: '', price: null, quantity: 2 }] },
        { id: 'inq-old', createdAt: at(24 * 45), page: 'catalog', sessionId: 's5', deviceId: 'd5', itemCount: 1, totalValue: 400,
            items: [{ name: 'ברז מטבח נשלף Life', sku: 'LIFE', size: '', color: '', price: 400, quantity: 1 }] }
    ];
    const phone = { type: 'mobile', os: 'iOS', browser: 'Safari', ua: 'Mozilla/5.0 (iPhone)', inApp: false, memory: 4, cores: 6, connection: '4g' };
    const insta = { type: 'mobile', os: 'Android', browser: 'Instagram', ua: 'Mozilla/5.0 Instagram', inApp: true, connection: '3g' };
    const desk = { type: 'desktop', os: 'Windows', browser: 'Chrome', ua: 'Mozilla/5.0 (Windows NT 10.0)', inApp: false };
    const logs = [
        { id: 'log-1', level: 'info', source: 'session', message: 'session start', timestamp: at(1), sessionId: 's1', deviceId: 'd1', deviceType: 'mobile', device: phone },
        { id: 'log-2', level: 'timing', source: 'load', message: 'load time', timestamp: at(1), sessionId: 's1', deviceId: 'd1', deviceType: 'mobile', device: phone, method: 'onSnapshot', productCount: 8, durationMs: 1800 },
        { id: 'log-3', level: 'info', source: 'session', message: 'session start', timestamp: at(4), sessionId: 's2', deviceId: 'd2', deviceType: 'mobile', device: insta },
        { id: 'log-4', level: 'warn', source: 'load', message: 'Timeout after 12s, trying fallback', timestamp: at(4), sessionId: 's2', deviceId: 'd2', deviceType: 'mobile', device: insta, retryCount: 1 },
        { id: 'log-5', level: 'error', source: 'firestore', message: 'onSnapshot error (products): permission-denied', timestamp: at(4), sessionId: 's2', deviceId: 'd2', deviceType: 'mobile', device: insta, code: 'permission-denied' },
        { id: 'log-6', level: 'info', source: 'session', message: 'session start', timestamp: at(26), sessionId: 's3', deviceId: 'd3', deviceType: 'desktop', device: desk },
        { id: 'log-7', level: 'timing', source: 'load', message: 'load time', timestamp: at(26), sessionId: 's3', deviceId: 'd3', deviceType: 'desktop', device: desk, method: 'onSnapshot', productCount: 8, durationMs: 950 },
        { id: 'log-8', level: 'info', source: 'session', message: 'session start', timestamp: at(50), sessionId: 's6', deviceId: 'd1', deviceType: 'mobile', device: phone },
        { id: 'log-9', level: 'error', source: 'image', message: 'תמונה לא נטענה', timestamp: at(50), sessionId: 's6', deviceId: 'd1', deviceType: 'mobile', device: phone, productName: 'ברז מטבח נשלף Life' },
        { id: 'log-old', level: 'info', source: 'session', message: 'session start', timestamp: at(24 * 12), sessionId: 's7', deviceId: 'd7', deviceType: 'desktop', device: desk }
    ];
    const events = [
        { id: 'ev-1', type: 'product_view', productId: 'p-malibu', productName: 'ארון אמבטיה מאליבו לבן', categoryId: 'cat-cabinets', categoryName: 'ארונות אמבטיה', createdAt: at(1), sessionId: 's1', deviceId: 'd1' },
        { id: 'ev-2', type: 'product_view', productId: 'p-malibu', productName: 'ארון אמבטיה מאליבו לבן', createdAt: at(4), sessionId: 's2', deviceId: 'd2' },
        { id: 'ev-3', type: 'product_view', productId: 'p-corner', productName: 'מקלחון פינתי', createdAt: at(4), sessionId: 's2', deviceId: 'd2' },
        { id: 'ev-4', type: 'category_view', categoryId: 'cat-showers', categoryName: 'מקלחונים', createdAt: at(4), sessionId: 's2', deviceId: 'd2' },
        { id: 'ev-5', type: 'favorite_add', productId: 'p-corner', productName: 'מקלחון פינתי', createdAt: at(4), sessionId: 's2', deviceId: 'd2' },
        { id: 'ev-6', type: 'whatsapp_send', value: 2, createdAt: at(2), sessionId: 's1', deviceId: 'd1' }
    ];
    const settings = [
        { id: 'site', heroTitle: 'Glasseria', heroSubtitle: 'בחרו מוצרים ושלחו אלינו', bannerVisible: false, bannerText: '', contactPhone: '052-404-8371', contactHours: '' }
    ];
    return { categories, subcategories, products, inquiries, logs, events, settings };
}

module.exports = { build };
