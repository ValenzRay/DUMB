/* Bean Boy Studios — Dialogue Recording Studio
 * zip.js: local ZIP reader/writer (store + deflate via DecompressionStream).
 * No external libraries or network access.
 */
(function (global) {
  'use strict';

  var MAX_ENTRIES = 2000;
  var MAX_TOTAL_BYTES = 250 * 1024 * 1024;
  var MAX_FILE_BYTES = 100 * 1024 * 1024;

  var crcTable = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(u8, seed) {
    var c = (seed === undefined ? 0 : seed) ^ 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function u16(u8, p) { return u8[p] | (u8[p + 1] << 8); }
  function u32(u8, p) { return (u8[p] | (u8[p + 1] << 8) | (u8[p + 2] << 16) | (u8[p + 3] << 24)) >>> 0; }

  function decodeUtf8(bytes) {
    if (typeof TextDecoder === 'undefined') throw new Error('This browser cannot decode ZIP entry names.');
    return new TextDecoder('utf-8').decode(bytes);
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder === 'undefined') throw new Error('This browser cannot encode ZIP entry names.');
    return new TextEncoder().encode(str);
  }

  // Normalize and validate an archive or manifest path. Throws an Error with a
  // human-readable reason when the path is unsafe or malformed.
  function normalizePath(raw, allowDirectory) {
    if (typeof raw !== 'string') throw new Error('Path must be a text string.');
    if (!raw.length) throw new Error('Path is empty.');
    if (raw.indexOf('\0') !== -1) throw new Error('Path contains a null character.');
    if (raw.length > 400) throw new Error('Path is too long.');
    var name = raw.replace(/\\/g, '/');
    var isDir = name.charAt(name.length - 1) === '/';
    if (isDir && !allowDirectory) throw new Error('Path must name a file, not a directory.');
    if (isDir) name = name.slice(0, -1);
    if (!name.length) throw new Error('Path is empty.');
    if (name.charAt(0) === '/') throw new Error('Path must be relative, not absolute.');
    if (/^[A-Za-z]:/.test(name)) throw new Error('Path must not contain a drive letter.');
    if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(name)) throw new Error('Path must not contain a URL scheme.');
    var parts = name.split('/');
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (!part || part === '.' || part === '..') {
        throw new Error('Path contains an unsafe segment ("." or "..").');
      }
      if (part.length > 255) throw new Error('A path segment is too long.');
    }
    return { path: parts.join('/'), isDir: isDir };
  }

  function concatChunks(chunks, total) {
    var out = new Uint8Array(total);
    var off = 0;
    for (var i = 0; i < chunks.length; i++) { out.set(chunks[i], off); off += chunks[i].length; }
    return out;
  }

  async function inflateRaw(data) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser cannot decompress deflated ZIP entries. Use Safari 16.4 or newer, or save the package with no compression.');
    }
    var stream;
    try {
      stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    } catch (e) {
      throw new Error('This browser cannot decompress deflated ZIP entries (deflate-raw is unavailable).');
    }
    var reader = stream.getReader();
    var chunks = [];
    var total = 0;
    while (true) {
      var r = await reader.read();
      if (r.done) break;
      if (r.value && r.value.length) {
        chunks.push(r.value);
        total += r.value.length;
        if (total > MAX_FILE_BYTES) { try { await reader.cancel(); } catch (e) {} throw new Error('A ZIP entry expands beyond the safe size limit.'); }
      }
    }
    return concatChunks(chunks, total);
  }

  async function readZip(input) {
    var u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (u8.length < 22) throw new Error('Not a valid ZIP archive (the file is too small).');
    var eocd = -1;
    var min = Math.max(0, u8.length - 65557);
    for (var p = u8.length - 22; p >= min; p--) {
      if (u8[p] === 0x50 && u8[p + 1] === 0x4B && u8[p + 2] === 0x05 && u8[p + 3] === 0x06) { eocd = p; break; }
    }
    if (eocd < 0) throw new Error('Not a valid ZIP archive (the end record is missing).');
    var disk = u16(u8, eocd + 4), cdDisk = u16(u8, eocd + 6);
    var diskEntries = u16(u8, eocd + 8), totalEntries = u16(u8, eocd + 10);
    var cdSize = u32(u8, eocd + 12), cdOffset = u32(u8, eocd + 16);
    if (disk !== 0 || cdDisk !== 0 || diskEntries !== totalEntries) throw new Error('Multi-disk ZIP archives are not supported.');
    if (totalEntries === 0xFFFF || cdSize === 0xFFFFFFFF || cdOffset === 0xFFFFFFFF) throw new Error('ZIP64 archives are not supported. Make a standard ZIP package.');
    if (totalEntries === 0) throw new Error('The ZIP archive contains no files.');
    if (totalEntries > MAX_ENTRIES) throw new Error('The ZIP archive has too many entries (' + totalEntries + '; maximum ' + MAX_ENTRIES + ').');
    if (cdOffset + cdSize > u8.length) throw new Error('The ZIP central directory is outside the file.');

    var ptr = cdOffset;
    var entries = [];
    var files = {};
    var seen = {};
    var totalUncompressed = 0;
    for (var i = 0; i < totalEntries; i++) {
      if (ptr + 46 > u8.length || u32(u8, ptr) !== 0x02014b50) throw new Error('The ZIP central directory is malformed (entry ' + (i + 1) + ').');
      var flags = u16(u8, ptr + 8), method = u16(u8, ptr + 10);
      var crc = u32(u8, ptr + 16), compSize = u32(u8, ptr + 20), uncompSize = u32(u8, ptr + 24);
      var nameLen = u16(u8, ptr + 28), extraLen = u16(u8, ptr + 30), commentLen = u16(u8, ptr + 32);
      var diskStart = u16(u8, ptr + 34);
      var extAttr = u32(u8, ptr + 38);
      var localOffset = u32(u8, ptr + 42);
      var nameStart = ptr + 46;
      var nextPtr = nameStart + nameLen + extraLen + commentLen;
      if (nextPtr > u8.length) throw new Error('The ZIP central directory is truncated (entry ' + (i + 1) + ').');
      if (flags & 0x0001) throw new Error('Encrypted ZIP archives are not supported.');
      if (diskStart !== 0) throw new Error('Multi-disk ZIP archives are not supported.');
      if (method !== 0 && method !== 8) throw new Error('Unsupported ZIP compression method ' + method + '. Use standard Deflate or no compression.');
      var rawName = decodeUtf8(u8.subarray(nameStart, nameStart + nameLen));
      var norm;
      try { norm = normalizePath(rawName, true); }
      catch (e) { throw new Error('Unsafe archive entry "' + rawName + '": ' + e.message); }
      ptr = nextPtr;
      // Ignore explicit directory entries after validating their path.
      if (norm.isDir) continue;
      if (seen[norm.path]) throw new Error('The ZIP archive contains duplicate entry "' + norm.path + '".');
      seen[norm.path] = true;
      if (extAttr && ((extAttr >>> 16) & 0xF000) === 0xA000) throw new Error('Symbolic links are not allowed in the package ("' + norm.path + '").');
      if (uncompSize > MAX_FILE_BYTES) throw new Error('File "' + norm.path + '" is too large (' + uncompSize + ' bytes; maximum ' + MAX_FILE_BYTES + ').');
      if (compSize > MAX_FILE_BYTES) throw new Error('Compressed file "' + norm.path + '" is too large.');
      totalUncompressed += uncompSize;
      if (totalUncompressed > MAX_TOTAL_BYTES) throw new Error('The ZIP package expands beyond the safe total size limit (' + MAX_TOTAL_BYTES + ' bytes).');
      if (method === 8 && uncompSize > 5 * 1024 * 1024 && compSize > 0 && (uncompSize / compSize) > 200) {
        throw new Error('File "' + norm.path + '" has a suspicious compression ratio and was rejected.');
      }
      if (localOffset + 30 > u8.length || u32(u8, localOffset) !== 0x04034b50) throw new Error('The ZIP local entry for "' + norm.path + '" is malformed.');
      var lNameLen = u16(u8, localOffset + 26), lExtraLen = u16(u8, localOffset + 28);
      var dataStart = localOffset + 30 + lNameLen + lExtraLen;
      if (dataStart + compSize > u8.length) throw new Error('The ZIP data for "' + norm.path + '" is outside the file.');
      var compData = u8.subarray(dataStart, dataStart + compSize);
      var raw;
      if (method === 0) {
        if (compSize !== uncompSize) throw new Error('Stored file "' + norm.path + '" has mismatched sizes.');
        raw = new Uint8Array(compData);
      } else {
        try { raw = await inflateRaw(compData); }
        catch (e) { throw new Error('Could not decompress "' + norm.path + '": ' + e.message); }
      }
      if (raw.length !== uncompSize) throw new Error('Extracted size mismatch for "' + norm.path + '".');
      var actualCrc = crc32(raw);
      if (actualCrc !== crc) throw new Error('CRC check failed for "' + norm.path + '". The ZIP file may be damaged.');
      files[norm.path] = raw;
      entries.push({ path: norm.path, data: raw, size: raw.length, method: method });
    }
    if (ptr > cdOffset + cdSize + 1) throw new Error('The ZIP central directory is malformed.');
    return { files: files, entries: entries };
  }

  function dosDateTime(d) {
    var year = d.getFullYear();
    if (year < 1980) year = 1980;
    var time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((Math.floor(d.getSeconds() / 2)) & 31);
    var date = (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time: time, date: date };
  }

  // entries: [{ path, data: Uint8Array|ArrayBuffer|string }]. Writes a standard
  // store-only ZIP with CRC32, UTF-8 names and no external compression.
  function createZip(entries) {
    if (!Array.isArray(entries) || !entries.length) throw new Error('Export needs at least one file.');
    var now = dosDateTime(new Date());
    var localParts = [], centralParts = [];
    var offset = 0, seen = {};
    for (var i = 0; i < entries.length; i++) {
      var en = entries[i];
      var norm = normalizePath(en.path, false).path;
      if (seen[norm]) throw new Error('Duplicate export path "' + norm + '".');
      seen[norm] = true;
      var nameBytes = encodeUtf8(norm);
      var data;
      if (typeof en.data === 'string') data = encodeUtf8(en.data);
      else if (en.data instanceof Uint8Array) data = en.data;
      else if (en.data instanceof ArrayBuffer) data = new Uint8Array(en.data);
      else if (en.data && en.data.buffer instanceof ArrayBuffer) data = new Uint8Array(en.data.buffer, en.data.byteOffset, en.data.byteLength);
      else throw new Error('Invalid export data for "' + norm + '".');
      if (data.length > MAX_FILE_BYTES) throw new Error('Export file "' + norm + '" is too large.');
      var crc = crc32(data);
      // Local file header (30 bytes + name)
      var lh = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);           // version needed
      lv.setUint16(6, 0x0800, true);       // UTF-8 name flag
      lv.setUint16(8, 0, true);            // method: store
      lv.setUint16(10, now.time, true);
      lv.setUint16(12, now.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      localParts.push(lh, data);
      // Central directory header (46 bytes + name)
      var ch = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);           // version made by
      cv.setUint16(6, 20, true);           // version needed
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, now.time, true);
      cv.setUint16(14, now.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centralParts.push(ch);
      offset += lh.length + data.length;
    }
    var centralSize = 0;
    for (var c = 0; c < centralParts.length; c++) centralSize += centralParts[c].length;
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);
    var all = localParts.concat(centralParts, [eocd]);
    var total = 0;
    for (var a = 0; a < all.length; a++) total += all[a].length;
    return concatChunks(all, total);
  }

  var api = { readZip: readZip, createZip: createZip, crc32: crc32, normalizePath: normalizePath };
  global.BBZip = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
