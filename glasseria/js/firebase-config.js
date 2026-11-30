// Firebase Configuration
const firebaseConfig = {
    apiKey: "AIzaSyBaQbwRvxuraWb2ax6ijFNoxE6OXKhgVm8",
    authDomain: "glasseria-3761f.firebaseapp.com",
    projectId: "glasseria-3761f",
    storageBucket: "glasseria-3761f.firebasestorage.app",
    messagingSenderId: "1039571860801",
    appId: "1:1039571860801:web:1bb49bbf44bfd560ddb5c0"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Long polling for every visitor, computers included.
// Measured on 30.11.2026 from a computer browser: with the SDK defaults 6 of 10 page loads
// waited 30-45 seconds or more for the products ("Backend didn't respond within 10
// seconds"); with this line 10 of 10 loaded in about 2 seconds. Phones have used it since
// the 3G failures.
// The line does two things: it forces long polling, and - because settings() without
// { merge: true } REPLACES the SDK's own defaults - it also switches off "fetch streams",
// which the SDK changelog names as the cause of hanging queries in this version (10.7.1;
// rolled back by Firebase in 10.11.1). Do NOT add { merge: true } here (the console
// warning that suggests it can be ignored): that would switch fetch streams back on.
const db = firebase.firestore();
db.settings({ experimentalForceLongPolling: true });

// Enable offline persistence - with Safari/iOS safety
// Note: enablePersistence can cause empty-cache issues on first visit;
// app.js handles this by checking snapshot.metadata.fromCache
db.enablePersistence({ synchronizeTabs: true })
    .then(() => { window._glasseriaPersistence = 'ok'; })
    .catch((err) => {
        window._glasseriaPersistence = err.code || 'error';
        if (err.code === 'failed-precondition') {
            console.warn('Firestore persistence: multiple tabs open');
        } else if (err.code === 'unimplemented') {
            console.warn('Firestore persistence: not supported by browser');
        } else {
            // On Safari/iOS, persistence can silently fail - log it
            console.warn('Firestore persistence error:', err.code, err.message);
        }
        // Surface to the admin log (logger.js has loaded by the time this async catch runs)
        if (typeof GlasseriaLogger !== 'undefined') {
            GlasseriaLogger.warn('persistence', 'Persistence failed: ' + (err.code || err.message || 'unknown'), { code: err.code || '' });
        }
    });

// Initialize Storage (only available when SDK is loaded - admin pages)
const storage = typeof firebase.storage === 'function' ? firebase.storage() : null;

// Initialize Auth (only available when SDK is loaded - admin pages)
const auth = typeof firebase.auth === 'function' ? firebase.auth() : null;

// Collections References
const categoriesCollection = db.collection('glasseria_categories');
const subcategoriesCollection = db.collection('glasseria_subcategories');
const productsCollection = db.collection('glasseria_products');
const inquiriesCollection = db.collection('glasseria_inquiries');
const eventsCollection = db.collection('glasseria_events');
const settingsCollection = db.collection('glasseria_settings');
const SETTINGS_DOC_ID = 'site';

// Storage References (only available when storage SDK is loaded - admin pages)
const storageRef = storage ? storage.ref() : null;
const categoriesImagesRef = storageRef ? storageRef.child('glasseria/categories') : null;
const subcategoriesImagesRef = storageRef ? storageRef.child('glasseria/subcategories') : null;
const productsImagesRef = storageRef ? storageRef.child('glasseria/products') : null;
