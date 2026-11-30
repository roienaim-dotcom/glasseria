// Local stand-in for the Firebase SDK (app + firestore + storage + auth, the "compat" API
// the admin panel uses). It is served to the admin page IN PLACE of the SDK files, so the
// panel can be opened "after login", clicked through and checked with no network at all:
// nothing is read from the real database and nothing can be written to it.
//
//   window.__MOCK_DATA__        collections as arrays of plain objects with an "id":
//                               { categories, subcategories, products, inquiries, events, logs, settings }
//                               a time is written as { seconds, nanoseconds }
//   window.__MOCK_SIGNED_OUT__  true = the page opens on the login screen
//   window.__fb                 what the checks read: store, writes, uploads, deleted files
//
// Every write changes the data in memory (the screen updates as it would for real) and is
// recorded in window.__fb.writes in a plain form, so two versions of the panel can be
// compared write for write.
(function () {
    'use strict';
    var DATA = window.__MOCK_DATA__ || {};
    var PREFIX = 'glasseria_';

    // ---------- times ----------
    function stamp(ms) {
        return { seconds: Math.floor(ms / 1000), nanoseconds: 0, toMillis: function () { return ms; }, toDate: function () { return new Date(ms); } };
    }
    function isStamp(v) { return !!v && typeof v === 'object' && typeof v.toMillis === 'function'; }
    function revive(value) {
        if (Array.isArray(value)) return value.map(revive);
        if (value && typeof value === 'object') {
            var keys = Object.keys(value);
            if (keys.length === 2 && typeof value.seconds === 'number' && typeof value.nanoseconds === 'number') {
                return stamp(value.seconds * 1000 + Math.round(value.nanoseconds / 1e6));
            }
            var out = {};
            keys.forEach(function (k) { out[k] = revive(value[k]); });
            return out;
        }
        return value;
    }
    function copy(value) {
        if (Array.isArray(value)) return value.map(copy);
        if (isStamp(value)) return value;
        if (value && typeof value === 'object') {
            var out = {};
            Object.keys(value).forEach(function (k) { out[k] = copy(value[k]); });
            return out;
        }
        return value;
    }

    // ---------- the data ----------
    var store = {};
    Object.keys(DATA).forEach(function (short) {
        store[PREFIX + short] = (DATA[short] || []).map(revive);
    });
    function rows(name) { return store[name] || (store[name] = []); }

    var writes = [];
    var uploads = [];
    var deletedFiles = [];
    var seq = 0;
    var SERVER_TIME = { __sentinel: 'serverTimestamp' };

    // plain form of a write, the same in every run: times and files become fixed words
    function plain(value) {
        if (value === SERVER_TIME) return '__serverTimestamp__';
        if (value && value.__sentinel === 'arrayUnion') return { __arrayUnion__: value.values.map(plain) };
        if (isStamp(value)) return '__time__';
        if (typeof Blob !== 'undefined' && value instanceof Blob) return '__file__';
        if (Array.isArray(value)) return value.map(plain);
        if (value && typeof value === 'object') {
            var out = {};
            Object.keys(value).sort().forEach(function (k) { out[k] = plain(value[k]); });
            return out;
        }
        // an uploaded file gets the time in its name: the same word in every run
        if (typeof value === 'string' && value.indexOf('https://mock.storage.invalid/') === 0) return value.replace(/\d{10,}/g, '<time>');
        // "now" as a number (milliseconds): the same word in every run
        if (typeof value === 'number' && value > 1500000000000) return '__now__';
        return value === undefined ? '__undefined__' : value;
    }
    function record(op, name, id, data) {
        writes.push({ op: op, collection: name, id: id, data: data === undefined ? null : plain(data) });
    }
    // The real database refuses a field whose value is undefined (the whole write fails).
    function refuseUndefined(data, where) {
        (function walk(value, path) {
            if (value === undefined) throw Object.assign(new Error('Unsupported field value: undefined (found in field ' + path + ' in ' + where + ')'), { code: 'invalid-argument' });
            if (value && typeof value === 'object' && !isStamp(value) && value !== SERVER_TIME && !(typeof Blob !== 'undefined' && value instanceof Blob)) {
                Object.keys(value).forEach(function (k) { walk(value[k], path ? path + '.' + k : k); });
            }
        })(data, '');
    }
    // values as they are stored: "server time" becomes now, arrayUnion is merged in
    function settle(data, existing) {
        var out = {};
        Object.keys(data).forEach(function (k) {
            var v = data[k];
            if (v === SERVER_TIME) out[k] = stamp(Date.now());
            else if (v && v.__sentinel === 'arrayUnion') {
                var list = Array.isArray(existing && existing[k]) ? existing[k].slice() : [];
                v.values.forEach(function (x) { if (list.indexOf(x) === -1) list.push(x); });
                out[k] = list;
            } else out[k] = copy(v);
        });
        return out;
    }

    // ---------- listeners ----------
    var listeners = [];
    function notify(name) {
        listeners.filter(function (l) { return l.name === name; }).forEach(function (l) {
            setTimeout(function () { if (listeners.indexOf(l) !== -1) l.fire(); }, 0);
        });
    }

    // ---------- reading ----------
    function comparable(v) { return isStamp(v) ? v.toMillis() : v; }
    function run(name, steps) {
        var list = rows(name).slice();
        steps.forEach(function (s) {
            if (s.t === 'where') {
                var want = comparable(s.v);
                list = list.filter(function (d) {
                    var got = comparable(d[s.f]);
                    if (got === undefined) return false;
                    if (s.op === '==') return got === want;
                    if (s.op === '!=') return got !== want;
                    if (s.op === '>') return got > want;
                    if (s.op === '>=') return got >= want;
                    if (s.op === '<') return got < want;
                    if (s.op === '<=') return got <= want;
                    return false;
                });
            } else if (s.t === 'order') {
                // like the real thing: a document without the field is left out
                list = list.filter(function (d) { return d[s.f] !== undefined && d[s.f] !== null; });
                list.sort(function (a, b) {
                    var x = comparable(a[s.f]), y = comparable(b[s.f]);
                    var r = x < y ? -1 : (x > y ? 1 : 0);
                    return s.dir === 'desc' ? -r : r;
                });
            } else if (s.t === 'limit') {
                list = list.slice(0, s.n);
            }
        });
        return list;
    }
    function docSnapshot(name, d, id) {
        return {
            id: d ? d.id : id,
            exists: !!d,
            ref: docRef(name, d ? d.id : id),
            data: function () { if (!d) return undefined; var c = copy(d); delete c.id; return c; }
        };
    }
    function snapshot(name, list) {
        var docs = list.map(function (d) { return docSnapshot(name, d); });
        return { size: docs.length, empty: docs.length === 0, docs: docs, metadata: { fromCache: false, hasPendingWrites: false }, forEach: function (cb) { docs.forEach(cb); } };
    }

    // ---------- writing ----------
    function find(name, id) { return rows(name).filter(function (d) { return d.id === id; })[0]; }
    function applySet(name, id, data, options) {
        var existing = find(name, id);
        var values = settle(data, existing);
        if (existing && options && options.merge) Object.assign(existing, values);
        else if (existing) { Object.keys(existing).forEach(function (k) { if (k !== 'id') delete existing[k]; }); Object.assign(existing, values); }
        else rows(name).push(Object.assign({ id: id }, values));
        notify(name);
    }
    function applyUpdate(name, id, data) {
        var existing = find(name, id);
        if (!existing) return Promise.reject(Object.assign(new Error('No document to update: ' + name + '/' + id), { code: 'not-found' }));
        Object.assign(existing, settle(data, existing));
        notify(name);
        return Promise.resolve();
    }
    function applyDelete(name, id) {
        var list = rows(name);
        var existing = find(name, id);
        if (existing) list.splice(list.indexOf(existing), 1);
        notify(name);
    }
    function docRef(name, id) {
        return {
            id: id,
            path: name + '/' + id,
            get: function () { return Promise.resolve(docSnapshot(name, find(name, id), id)); },
            set: function (data, options) { try { refuseUndefined(data, name + '/' + id); } catch (e) { return Promise.reject(e); } record(options && options.merge ? 'set-merge' : 'set', name, id, data); applySet(name, id, data, options); return Promise.resolve(); },
            update: function (data) { try { refuseUndefined(data, name + '/' + id); } catch (e) { return Promise.reject(e); } record('update', name, id, data); return applyUpdate(name, id, data); },
            delete: function () { record('delete', name, id); applyDelete(name, id); return Promise.resolve(); },
            onSnapshot: function (cb) {
                var l = { name: name, fire: function () { cb(docSnapshot(name, find(name, id), id)); } };
                listeners.push(l);
                setTimeout(function () { if (listeners.indexOf(l) !== -1) l.fire(); }, 10);
                return function () { var i = listeners.indexOf(l); if (i !== -1) listeners.splice(i, 1); };
            }
        };
    }
    function query(name, steps) {
        return {
            orderBy: function (field, dir) { return query(name, steps.concat([{ t: 'order', f: field, dir: dir || 'asc' }])); },
            where: function (field, op, value) { return query(name, steps.concat([{ t: 'where', f: field, op: op, v: value }])); },
            limit: function (n) { return query(name, steps.concat([{ t: 'limit', n: n }])); },
            get: function () { return Promise.resolve(snapshot(name, run(name, steps))); },
            onSnapshot: function (cb) {
                var l = { name: name, fire: function () { cb(snapshot(name, run(name, steps))); } };
                listeners.push(l);
                setTimeout(function () { if (listeners.indexOf(l) !== -1) l.fire(); }, 10);
                return function () { var i = listeners.indexOf(l); if (i !== -1) listeners.splice(i, 1); };
            },
            // collection only
            doc: function (id) {
                if (id === '') throw Object.assign(new Error('Invalid document reference: the id is empty'), { code: 'invalid-argument' });
                return docRef(name, id || ('mock' + (++seq)));
            },
            add: function (data) {
                try { refuseUndefined(data, name); } catch (e) { return Promise.reject(e); }
                var id = 'mock' + (++seq);
                record('add', name, id, data);
                rows(name).push(Object.assign({ id: id }, settle(data)));
                notify(name);
                return Promise.resolve(docRef(name, id));
            }
        };
    }
    function batch() {
        var ops = [];
        var checks = [];
        var name = function (ref) { return ref.path.split('/')[0]; };
        return {
            set: function (ref, data, options) { checks.push(function () { refuseUndefined(data, ref.path); }); ops.push(function () { record(options && options.merge ? 'batch-set-merge' : 'batch-set', name(ref), ref.id, data); applySet(name(ref), ref.id, data, options); }); return this; },
            update: function (ref, data) {
                checks.push(function () { refuseUndefined(data, ref.path); if (!find(name(ref), ref.id)) throw Object.assign(new Error('No document to update: ' + ref.path), { code: 'not-found' }); });
                ops.push(function () { record('batch-update', name(ref), ref.id, data); applyUpdate(name(ref), ref.id, data).catch(function () {}); });
                return this;
            },
            delete: function (ref) { ops.push(function () { record('batch-delete', name(ref), ref.id); applyDelete(name(ref), ref.id); }); return this; },
            // all or nothing, as in the real database: one bad write and nothing is written
            commit: function () {
                try { checks.forEach(function (c) { c(); }); } catch (e) { ops = []; checks = []; return Promise.reject(e); }
                ops.forEach(function (op) { op(); });
                ops = []; checks = [];
                return Promise.resolve();
            }
        };
    }

    // ---------- auth ----------
    var user = window.__MOCK_SIGNED_OUT__ ? null : { uid: 'mock-user', email: 'owner@example.com' };
    var authListeners = [];
    function tellAuth() { authListeners.slice().forEach(function (cb) { setTimeout(function () { cb(user); }, 0); }); }
    var auth = {
        onAuthStateChanged: function (cb) {
            authListeners.push(cb);
            setTimeout(function () { cb(user); }, 10);
            return function () { var i = authListeners.indexOf(cb); if (i !== -1) authListeners.splice(i, 1); };
        },
        signInWithEmailAndPassword: function (email, password) {
            if (password === 'wrong') return Promise.reject({ code: 'auth/wrong-password', message: 'wrong password' });
            user = { uid: 'mock-user', email: email };
            tellAuth();
            return Promise.resolve({ user: user });
        },
        signOut: function () { user = null; tellAuth(); return Promise.resolve(); },
        sendPasswordResetEmail: function (email) { record('password-reset', 'auth', email); return Promise.resolve(); }
    };
    Object.defineProperty(auth, 'currentUser', { get: function () { return user; } });

    // ---------- storage ----------
    function fileRef(path) {
        var url = 'https://mock.storage.invalid/v0/b/mock/o/' + encodeURIComponent(path) + '?alt=media';
        return {
            fullPath: path,
            child: function (more) { return fileRef(path + '/' + more); },
            put: function (file, metadata) {
                uploads.push({ path: path.replace(/\d{10,}/g, '<time>'), type: file && file.type, metadata: metadata || null });
                return Promise.resolve({ ref: { getDownloadURL: function () { return Promise.resolve(url); } } });
            },
            getDownloadURL: function () { return Promise.resolve(url); },
            delete: function () { deletedFiles.push(path); return Promise.resolve(); }
        };
    }
    var storage = {
        ref: function (path) { return fileRef(path || ''); },
        refFromURL: function (url) { return { delete: function () { deletedFiles.push(url); return Promise.resolve(); } }; }
    };

    // ---------- the SDK surface ----------
    var db = { settings: function () {}, enablePersistence: function () { return Promise.resolve(); }, collection: function (name) { return query(name, []); }, batch: batch };
    function firestore() { return db; }
    firestore.FieldValue = {
        serverTimestamp: function () { return SERVER_TIME; },
        arrayUnion: function () { return { __sentinel: 'arrayUnion', values: Array.prototype.slice.call(arguments) }; }
    };
    firestore.Timestamp = { fromDate: function (date) { return stamp(date.getTime()); }, now: function () { return stamp(Date.now()); } };

    window.firebase = {
        initializeApp: function () { return {}; },
        firestore: firestore,
        auth: function () { return auth; },
        storage: function () { return storage; }
    };
    window.__fb = { store: store, writes: writes, uploads: uploads, deletedFiles: deletedFiles, notify: notify };
})();
