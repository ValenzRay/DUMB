/* Bean Boy Studios — Dialogue Recording Studio
 * db.js: IndexedDB persistence for packages, cue audio, accepted recordings,
 * preserved incompatible recordings and app metadata. Has a small in-memory
 * fallback when the browser cannot provide IndexedDB, so the app can warn
 * clearly instead of failing silently. Large audio is stored as ArrayBuffer
 * or Blob records here, never in localStorage.
 */
(function (global) {
  'use strict';

  var DB_NAME = 'beanboy_dialogue_studio_v1';
  var DB_VERSION = 1;
  var STORES = ['packages', 'cueAudio', 'recordings', 'incompatible', 'meta'];
  var db = null;
  var dbPromise = null;
  var persistent = true;
  var openError = null;
  var memory = null;

  function memoryInit() {
    memory = {};
    STORES.forEach(function (s) { memory[s] = new Map(); });
  }

  function memoryApi() {
    if (!memory) memoryInit();
    return {
      getPackage: function (id) { return Promise.resolve(memory.packages.get(id) || null); },
      getAllPackages: function () { return Promise.resolve(Array.from(memory.packages.values())); },
      savePackageWithAudio: function (pkg, cueRecords) {
        Array.from(memory.cueAudio.values()).forEach(function (r) { if (r.packageId === pkg.packageId) memory.cueAudio.delete(r.key); });
        (cueRecords || []).forEach(function (r) { memory.cueAudio.set(r.key, r); });
        memory.packages.set(pkg.packageId, pkg);
        return Promise.resolve();
      },
      saveImport: function (pkg, cueRecords, removalKeys, incompatRecords) {
        Array.from(memory.cueAudio.values()).forEach(function (r) { if (r.packageId === pkg.packageId) memory.cueAudio.delete(r.key); });
        (cueRecords || []).forEach(function (r) { memory.cueAudio.set(r.key, r); });
        (removalKeys || []).forEach(function (k) { memory.recordings.delete(k); });
        (incompatRecords || []).forEach(function (r) { memory.incompatible.set(r.key, r); });
        memory.packages.set(pkg.packageId, pkg);
        return Promise.resolve();
      },
      savePackage: function (pkg) { memory.packages.set(pkg.packageId, pkg); return Promise.resolve(); },
      getCueAudio: function (packageId, path) { return Promise.resolve(memory.cueAudio.get(packageId + '::' + path) || null); },
      getAllCueAudio: function (packageId) { return Promise.resolve(Array.from(memory.cueAudio.values()).filter(function (r) { return r.packageId === packageId; })); },
      getRecordings: function (packageId) { return Promise.resolve(Array.from(memory.recordings.values()).filter(function (r) { return r.packageId === packageId; })); },
      acceptRecording: function (rec, pkg) {
        memory.recordings.set(rec.key, rec);
        if (pkg) memory.packages.set(pkg.packageId, pkg);
        return Promise.resolve();
      },
      getIncompatible: function (packageId) { return Promise.resolve(Array.from(memory.incompatible.values()).filter(function (r) { return r.packageId === packageId; })); },
      putIncompatible: function (rec) { memory.incompatible.set(rec.key, rec); return Promise.resolve(); },
      getMeta: function (key) { return Promise.resolve(memory.meta.has(key) ? memory.meta.get(key).value : null); },
      setMeta: function (key, value) { memory.meta.set(key, { key: key, value: value }); return Promise.resolve(); }
    };
  }

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      if (typeof indexedDB === 'undefined') {
        persistent = false;
        openError = 'IndexedDB is not available in this browser.';
        memoryApi();
        resolve(false);
        return;
      }
      var req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); }
      catch (e) {
        persistent = false;
        openError = String(e && e.message || e);
        memoryApi();
        resolve(false);
        return;
      }
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains('packages')) d.createObjectStore('packages', { keyPath: 'packageId' });
        if (!d.objectStoreNames.contains('cueAudio')) {
          var cs = d.createObjectStore('cueAudio', { keyPath: 'key' });
          cs.createIndex('packageId', 'packageId', { unique: false });
        }
        if (!d.objectStoreNames.contains('recordings')) {
          var rs = d.createObjectStore('recordings', { keyPath: 'key' });
          rs.createIndex('packageId', 'packageId', { unique: false });
        }
        if (!d.objectStoreNames.contains('incompatible')) {
          var is = d.createObjectStore('incompatible', { keyPath: 'key' });
          is.createIndex('packageId', 'packageId', { unique: false });
        }
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = function () { db = req.result; resolve(true); };
      req.onerror = function () {
        persistent = false;
        openError = req.error ? (req.error.message || String(req.error)) : 'Could not open browser storage.';
        memoryApi();
        resolve(false);
      };
      req.onblocked = function () {
        persistent = false;
        openError = 'Browser storage is blocked by another open studio tab.';
        memoryApi();
        resolve(false);
      };
    });
    return dbPromise;
  }

  function reqPromise(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Storage request failed.')); };
    });
  }

  function txPromise(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('Storage transaction failed.')); };
      tx.onabort = function () { reject(tx.error || new Error('Storage transaction was aborted.')); };
    });
  }

  function makeKey(packageId, suffix) { return packageId + '::' + suffix; }

  function crud() {
    if (!db) {
      if (!memory) memoryApi();
      return memoryApi();
    }
    return {
      getPackage: function (id) {
        var tx = db.transaction('packages', 'readonly');
        return reqPromise(tx.objectStore('packages').get(id)).then(function (v) { return v || null; });
      },
      getAllPackages: function () {
        var tx = db.transaction('packages', 'readonly');
        return reqPromise(tx.objectStore('packages').getAll());
      },
      savePackageWithAudio: function (pkg, cueRecords) {
        var tx = db.transaction(['packages', 'cueAudio'], 'readwrite');
        var pkgStore = tx.objectStore('packages');
        var cueStore = tx.objectStore('cueAudio');
        var idx = cueStore.index('packageId');
        var p = txPromise(tx);
        var keysReq = idx.getAllKeys(pkg.packageId);
        keysReq.onsuccess = function () {
          var keys = keysReq.result || [];
          for (var i = 0; i < keys.length; i++) cueStore.delete(keys[i]);
          for (var j = 0; j < (cueRecords || []).length; j++) cueStore.put(cueRecords[j]);
          pkgStore.put(pkg);
        };
        keysReq.onerror = function () { try { tx.abort(); } catch (e) {} };
        return p;
      },
      saveImport: function (pkg, cueRecords, removalKeys, incompatRecords) {
        var tx = db.transaction(['packages', 'cueAudio', 'recordings', 'incompatible'], 'readwrite');
        var pkgStore = tx.objectStore('packages');
        var cueStore = tx.objectStore('cueAudio');
        var recStore = tx.objectStore('recordings');
        var incStore = tx.objectStore('incompatible');
        var idx = cueStore.index('packageId');
        var p = txPromise(tx);
        var keysReq = idx.getAllKeys(pkg.packageId);
        keysReq.onsuccess = function () {
          var keys = keysReq.result || [];
          for (var i = 0; i < keys.length; i++) cueStore.delete(keys[i]);
          for (var j = 0; j < (cueRecords || []).length; j++) cueStore.put(cueRecords[j]);
          for (var k = 0; k < (removalKeys || []).length; k++) recStore.delete(removalKeys[k]);
          for (var m = 0; m < (incompatRecords || []).length; m++) incStore.put(incompatRecords[m]);
          pkgStore.put(pkg);
        };
        keysReq.onerror = function () { try { tx.abort(); } catch (e) {} };
        return p;
      },
      savePackage: function (pkg) {
        var tx = db.transaction('packages', 'readwrite');
        tx.objectStore('packages').put(pkg);
        return txPromise(tx);
      },
      getCueAudio: function (packageId, path) {
        var tx = db.transaction('cueAudio', 'readonly');
        return reqPromise(tx.objectStore('cueAudio').get(makeKey(packageId, path))).then(function (v) { return v || null; });
      },
      getAllCueAudio: function (packageId) {
        var tx = db.transaction('cueAudio', 'readonly');
        return reqPromise(tx.objectStore('cueAudio').index('packageId').getAll(packageId));
      },
      getRecordings: function (packageId) {
        var tx = db.transaction('recordings', 'readonly');
        return reqPromise(tx.objectStore('recordings').index('packageId').getAll(packageId));
      },
      acceptRecording: function (rec, pkg) {
        var tx = db.transaction(['recordings', 'packages'], 'readwrite');
        var p = txPromise(tx);
        tx.objectStore('recordings').put(rec);
        if (pkg) tx.objectStore('packages').put(pkg);
        return p;
      },
      getIncompatible: function (packageId) {
        var tx = db.transaction('incompatible', 'readonly');
        return reqPromise(tx.objectStore('incompatible').index('packageId').getAll(packageId));
      },
      putIncompatible: function (rec) {
        var tx = db.transaction('incompatible', 'readwrite');
        tx.objectStore('incompatible').put(rec);
        return txPromise(tx);
      },
      getMeta: function (key) {
        var tx = db.transaction('meta', 'readonly');
        return reqPromise(tx.objectStore('meta').get(key)).then(function (v) { return v ? v.value : null; });
      },
      setMeta: function (key, value) {
        var tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key: key, value: value });
        return txPromise(tx);
      }
    };
  }

  function call(method) {
    var args = Array.prototype.slice.call(arguments, 1);
    return open().then(function () {
      var api = crud();
      return api[method].apply(api, args);
    });
  }

  var api = {
    open: open,
    isPersistent: function () { return persistent; },
    openError: function () { return openError; },
    getPackage: function (id) { return call('getPackage', id); },
    getAllPackages: function () { return call('getAllPackages'); },
    savePackageWithAudio: function (pkg, cueRecords) { return call('savePackageWithAudio', pkg, cueRecords); },
    saveImport: function (pkg, cueRecords, removalKeys, incompatRecords) { return call('saveImport', pkg, cueRecords, removalKeys, incompatRecords); },
    savePackage: function (pkg) { return call('savePackage', pkg); },
    getCueAudio: function (packageId, path) { return call('getCueAudio', packageId, path); },
    getAllCueAudio: function (packageId) { return call('getAllCueAudio', packageId); },
    getRecordings: function (packageId) { return call('getRecordings', packageId); },
    acceptRecording: function (rec, pkg) { return call('acceptRecording', rec, pkg); },
    getIncompatible: function (packageId) { return call('getIncompatible', packageId); },
    putIncompatible: function (rec) { return call('putIncompatible', rec); },
    getMeta: function (key) { return call('getMeta', key); },
    setMeta: function (key, value) { return call('setMeta', key, value); }
  };
  global.BBDB = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
