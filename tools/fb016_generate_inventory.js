#!/usr/bin/env node
/* FB-016 D.U.M.B. release asset inventory generator (no third-party deps).
 *
 * Usage:
 *   node tools/fb016_generate_inventory.js [--release fb016.1.0] [--label "..."]
 *        [--out pwa/releases.json] [--baseline fb-015-audio-v1] [--check]
 *
 * What it does:
 *   1. Seeds the scan with the current campaign shell entry
 *      (playtest_freebuff_campaign_fb016e_v1.html, FB-016E) plus the FB-016E /
 *      FB-016D / FB-016C / FB-016B / FB-016A / FB-016 PWA modules (all earlier entries such as
 *      playtest_freebuff_campaign_pwa_v1.html stay in the inventory) and the
 *      approved campaign content (B1 scene, B1 demo pages, B2 scene and the
 *      embedded release media module).
 *   2. Recursively follows file-name references inside HTML/JS/JSON/CSS
 *      (script/link/fetch/string paths and runtime-generated relative paths
 *      that end in a known runtime extension) and keeps referenced files that
 *      exist in the repository and are not excluded.
 *   3. Adds explicit dynamic assets that are loaded through string
 *      concatenation (dialogue clip ids and B2 patient WAV lines).
 *   4. Splits every asset into "shell" (everything needed to open the campaign
 *      shell/title screen) and "campaign" (B1/B2 scenes, data, models, audio,
 *      video), attaches category/level metadata and SHA-256/byte integrity.
 *   5. Writes pwa/releases.json (schema DUMB-PWA-RELEASES v1), preserving other
 *      releases already listed there. --check verifies the file is current.
 *
 * Excluded: documentation, reports, archives, tools, pwa/ infrastructure
 * (stable shell files are cached by the service worker, not per release),
 * dialogue-studio/, grey1/ (unused reference), .github/, hidden dev folders.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
function arg(name, def) {
  const i = args.indexOf('--' + name);
  if (i < 0) return def;
  const v = args[i + 1];
  if (v === undefined || v.startsWith('--')) return true;
  return v;
}
const RELEASE_ID = String(arg('release', 'fb016.1.0'));
const LABEL = String(arg('label', 'FB-016 standalone PWA baseline (FB-007..FB-015 campaign, B1 + B2)'));
const BASELINE = String(arg('baseline', 'fb-015-audio-v1'));
const OUT = path.resolve(ROOT, String(arg('out', 'pwa/releases.json')));
const CHECK = !!arg('check', false);
const GENERATED_AT = new Date().toISOString();

const ENTRY = 'playtest_freebuff_campaign_fb017_v2.html';
const SHELL_EXTRA = [
  'freebuff_fb016_release_v1.js', 'freebuff_fb016_boot_v1.js', 'freebuff_fb016_backup_v1.js',
  'freebuff_fb016_update_v1.js', 'freebuff_fb016_pwa_v1.js', 'freebuff_fb016_ui_v1.js',
  'freebuff_fb016_test_v1.js', 'freebuff_agent_settings_v1.js',
  // FB-016A title front-end launcher + OPTIONS management UI + self-test, and the approved FB-016 entry
  // with its own launcher/UI modules (kept so the historical entry point stays in the inventory).
  'freebuff_campaign_page_fb016a_v1.js', 'freebuff_fb016a_ui_v1.js', 'freebuff_fb016a_test_v1.js',
  // FB-016B title front-end launcher + redesigned OPTIONS UI + self-test.
  'freebuff_campaign_page_fb016b_v1.js', 'freebuff_fb016b_ui_v1.js', 'freebuff_fb016b_test_v1.js',
  // FB-016C update-reliability launcher + streaming update manager + PWA controller + OPTIONS UI + self-test.
  'freebuff_campaign_page_fb016c_v1.js', 'freebuff_fb016c_update_v1.js', 'freebuff_fb016c_pwa_v1.js',
  'freebuff_fb016c_ui_v1.js', 'freebuff_fb016c_test_v1.js',
  // FB-016D B2 restoration launcher + self-healing synchronous-XHR preload bridge v2.
  'freebuff_campaign_page_fb016d_v1.js', 'freebuff_fb016d_preload_v2.js',
  // FB-016E post-import gameplay input restoration launcher + B2 entry path v3 (entry v2 stays for fb016.1.4).
  'freebuff_campaign_page_fb016e_v1.js', 'freebuff_campaign_b2_entry_v3.js',
  // FB-017 level-specific achievements: launcher copy, bootstrap hook and the B1/B2 gameplay adapters injected at
  // runtime, plus the fb016.1.5 entry point kept for rollback (registry/tracker/page/renderer v3 are loaded by the entry).
  'freebuff_campaign_page_fb017_v1.js', 'freebuff_fb017_bootstrap_v1.js',
  'freebuff_fb017_b1_adapter_v1.js', 'freebuff_fb017_b2_adapter_v1.js',
  // FB-017B / FB017.2.0 Campaign Stabilization Playtest: launcher copy, B2 entry path v4,
  // B2 stability helper, opt-in diagnostics page helper and the FB-017B old-B2 scene copy.
  'freebuff_campaign_page_fb017b_v1.js', 'freebuff_campaign_b2_entry_v4.js',
  'freebuff_fb017b_b2_stability_v1.js', 'freebuff_fb017b_page_v1.js',
  'fb017b/playtest_b2_scientist_v81_scene.html',
  // Earlier FB-017 entry point stays in the current inventory for fb017.1.0 rollback.
  'playtest_freebuff_campaign_fb017_v1.html',
  'playtest_freebuff_campaign_fb016e_v1.html',
  // Historical FB-016D entry point stays in the current inventory.
  'playtest_freebuff_campaign_fb016d_v1.html',
  // Earlier entry points stay in the current inventory so every historical playtest entry remains available.
  'playtest_freebuff_campaign_fb016c_v1.html', 'playtest_freebuff_campaign_fb016b_v1.html', 'playtest_freebuff_campaign_pwa_v1.html', 'freebuff_campaign_page_v3.js',
  // Read by approved code via synchronous XHR (boot page preloads them from the verified cache):
  'freebuff_fb016_preload_v1.js', 'freebuff_audio_manager_v1.js', 'freebuff_audio_probe_v1.js',
  'freebuff_audio_adapter_b1_v1.js', 'freebuff_audio_adapter_b2_v1.js', 'freebuff_fb015_acoustic_test_v1.js',
  'frank_hud_v81_checkpoint_bridge.js'
];
const CAMPAIGN_SEEDS = [
  'dumb_b1_v81.html',
  'playtest_b1_demo_v1.html',
  'playtest_b1_demo_fb016a_v1.html',
  'playtest_b1_demo_fb016b_v1.html',
  'playtest_b2_scientist_v81_scene.html',
  'fb017b/playtest_b2_scientist_v81_scene.html',
  'dumb_release_media.js'
];
// Assets loaded by string concatenation at runtime (not discoverable by name).
const DYNAMIC_EXTRAS = [
  'audio/MNT_01.mp3', 'audio/MNT_02.mp3', 'audio/RES_01.mp3', 'audio/RES_02.mp3',
  'audio/SEC_01.mp3', 'audio/SEC_02.mp3',
  'media/patient_line1_v2.wav', 'media/patient_line2_v2.wav', 'media/patient_line3_v2.wav',
  'media/orientation.m4a', 'media/frank_mirror.m4a'
];
const EXCLUDE_EXACT = new Set([
  'grey1/plasma.js', 'media/opening.mp4', 'media/opening_v4_demo.mp4',
  'b1_security_officer_true3d_v3_viewer.html'
]);
const EXCLUDE_PREFIXES = ['pwa/', 'tools/', 'dialogue-studio/', 'grey1/', '.github/', '.fb016dev/', 'node_modules/'];
const TEXT_EXT = new Set(['.html', '.htm', '.js', '.mjs', '.json', '.css', '.webmanifest']);
const REF_EXT = '(?:js|mjs|json|png|jpe?g|webp|gif|mp3|wav|m4a|mp4|ogg|css|svg|woff2?)';
const REF_RE = new RegExp('([A-Za-z0-9_\\-.\\/]+\\.' + REF_EXT + ')(?![\\w])(?:\\?[^\\s"\'`<>)]*)?', 'g');

function norm(p) { return String(p).replace(/\\/g, '/').replace(/^\.\//, ''); }
function isExcluded(p) {
  if (EXCLUDE_EXACT.has(p)) return true;
  for (const pre of EXCLUDE_PREFIXES) if (p.startsWith(pre)) return true;
  if (/\.(md|txt|zip|map|py|yml|yaml)$/i.test(p)) return true;
  if (p.startsWith('.')) return true;
  return false;
}
function isFile(p) { try { return fs.statSync(path.join(ROOT, p)).isFile(); } catch (e) { return false; } }
function extOf(p) { return path.extname(p).toLowerCase(); }
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

const cache = new Map();
function readText(p) {
  if (cache.has(p)) return cache.get(p);
  const buf = fs.readFileSync(path.join(ROOT, p));
  const txt = TEXT_EXT.has(extOf(p)) ? buf.toString('utf8') : '';
  cache.set(p, txt);
  return txt;
}

function scanRefs(fromFile) {
  const txt = readText(fromFile);
  if (!txt) return [];
  const out = new Set();
  let m;
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(txt))) {
    let raw = norm(m[1]);
    if (!raw || raw.length > 220) continue;
    if (/^[a-z]+:/i.test(raw) || raw.startsWith('/') || raw.startsWith('//')) continue;
    if (raw.includes('..')) continue;
    if (raw.startsWith('node_modules/') || raw.startsWith('http')) continue;
    const cands = [raw];
    const dir = path.posix.dirname(fromFile);
    if (dir && dir !== '.') cands.unshift(norm(dir + '/' + raw));
    for (const c of cands) {
      if (isExcluded(c)) continue;
      if (isFile(c)) { out.add(c); break; }
    }
  }
  return Array.from(out);
}

// Seeds and closure ----------------------------------------------------------
const entryScripts = scanRefs(ENTRY);
const shellSeeds = new Set([ENTRY, ...SHELL_EXTRA, ...entryScripts].filter(function (p) { return isFile(p) && !isExcluded(p) && !CAMPAIGN_SEEDS.includes(p); }));
const campaignSeedSet = new Set(CAMPAIGN_SEEDS.filter(function (p) { return isFile(p); }));

function closure(seeds, opts) {
  opts = opts || {};
  const seen = new Set();
  const queue = [];
  for (const s of seeds) { if (!seen.has(s)) { seen.add(s); queue.push(s); } }
  while (queue.length) {
    const f = queue.shift();
    for (const r of scanRefs(f)) {
      if (seen.has(r)) continue;
      if (opts.skip && opts.skip.has(r)) continue;
      seen.add(r);
      queue.push(r);
    }
  }
  return seen;
}
const shellSet = closure(shellSeeds, { skip: campaignSeedSet });
const b1Set = closure(['dumb_b1_v81.html', 'playtest_b1_demo_v1.html', 'dumb_release_media.js'].filter(isFile));
const b2Set = closure(['playtest_b2_scientist_v81_scene.html'].filter(isFile));
const campaignSet = new Set([...campaignSeedSet, ...b1Set, ...b2Set]);
for (const extra of DYNAMIC_EXTRAS) {
  if (isFile(extra) && !isExcluded(extra)) { campaignSet.add(extra); b2Set.add(extra); }
}
// A campaign seed always stays in the campaign group even if the shell scans it.
for (const s of campaignSeedSet) shellSet.delete(s);

const discovered = new Set([...shellSet, ...campaignSet].filter(function (p) { return isFile(p) && !isExcluded(p); }));
// The lightweight shell is exactly the campaign shell entry, the scripts it
// loads directly and the FB-016 PWA/boot modules. Orchestration scripts also
// mention B1/B2 assets by name; those belong to the campaign content group.
const shellGroup = new Set([ENTRY, ...entryScripts, ...SHELL_EXTRA, 'freebuff_fb016_release_v1.js', 'freebuff_fb016_boot_v1.js'].filter(function (p) { return isFile(p) && !isExcluded(p); }));
const allPaths = discovered;

function classify(p, group) {
  const e = extOf(p);
  const base = path.posix.basename(p);
  if (group === 'shell') {
    if (e === '.html') return 'interface';
    if (/^freebuff_fb016_/.test(base)) return 'pwa-infrastructure';
    if (/audio|fb015/i.test(base)) return 'audio-infrastructure';
    return 'javascript';
  }
  if (e === '.html') return 'level';
  if (e === '.mp4' || e === '.webm') return 'cinematic-video';
  if (e === '.mp3' || e === '.wav' || e === '.m4a' || e === '.ogg') return 'dialogue-recording';
  if (e === '.png' || e === '.jpg' || e === '.jpeg' || e === '.webp' || e === '.gif' || e === '.svg') return 'texture';
  if (e === '.css') return 'stylesheet';
  if (e === '.json') return /atlas|asset_pack|true3d|rig|model|skeleton/i.test(base) ? 'model' : 'data';
  if (e === '.js' || e === '.mjs') {
    if (base === 'dumb_release_media.js') return 'cinematic-video';
    if (/dialogue|voice/i.test(base)) return 'dialogue-data';
    if (/audio|fb015/i.test(base)) return 'audio-infrastructure';
    if (/^dumb_/.test(base)) return 'data';
    return 'javascript';
  }
  return 'other';
}
function levelOf(p, group) {
  if (group === 'shell') return 'shell';
  const b1 = b1Set.has(p), b2 = b2Set.has(p);
  if (b1 && !b2) return 'B1';
  if (b2 && !b1) return 'B2';
  if (b1 && b2) {
    if (/b1|frank|survivor|guard|mnt|res_|sec_|orientation|opening/i.test(p) && !/b2|scientist|patient_line/i.test(p)) return 'B1';
    if (/b2|scientist|medical|triage|patient_line/i.test(p)) return 'B2';
    return 'shared';
  }
  if (/b2|scientist|medical|triage|patient_line/i.test(p)) return 'B2';
  if (/b1|frank|survivor|guard|mnt|res_|sec_|orientation|opening/i.test(p)) return 'B1';
  return 'shared';
}

const assets = Array.from(allPaths).sort().map(function (p) {
  const buf = fs.readFileSync(path.join(ROOT, p));
  const group = shellGroup.has(p) ? 'shell' : 'campaign';
  return { path: p, bytes: buf.length, sha256: sha256(buf), group: group, category: classify(p, group), level: levelOf(p, group) };
});

function totalsOf(list) {
  const t = { assets: list.length, bytes: 0, shell: { assets: 0, bytes: 0 }, campaign: { assets: 0, bytes: 0 } };
  for (const a of list) { t.bytes += a.bytes; t[a.group].assets++; t[a.group].bytes += a.bytes; }
  return t;
}
function releaseObject(list, createdAt) {
  const totals = totalsOf(list);
  return {
    id: RELEASE_ID, createdAt: createdAt || GENERATED_AT, label: LABEL, baseline: BASELINE,
    entry: ENTRY, virtualEntry: 'run/' + ENTRY,
    assets: list, totals: totals
  };
}

let manifest;
const existing = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
if (existing && existing.schema === 'DUMB-PWA-RELEASES' && existing.schemaVersion === 1 && existing.appId === 'dumb-pwa') {
  manifest = existing;
  const prevRel = manifest.releases[RELEASE_ID];
  manifest.releases[RELEASE_ID] = releaseObject(assets, prevRel && prevRel.createdAt);
  manifest.current = RELEASE_ID;
} else {
  manifest = {
    schema: 'DUMB-PWA-RELEASES', schemaVersion: 1, appId: 'dumb-pwa',
    generatedBy: 'tools/fb016_generate_inventory.js',
    releases: { [RELEASE_ID]: releaseObject(assets) },
    current: RELEASE_ID
  };
}
const rel = manifest.releases[manifest.current];

function summarize(m) {
  const out = {};
  for (const id of Object.keys(m.releases || {})) {
    const r = m.releases[id], t = r.totals || totalsOf(r.assets || []);
    out[id] = { assets: t.assets, bytes: t.bytes, shell: t.shell, campaign: t.campaign };
  }
  return out;
}

// FB-016C: compact deterministic layout (one asset per line). The inventory is
// ~30% smaller than the previous pretty-printed form and stays readable line by line.
function serializeManifest(m) {
  var out = '{\n';
  var keys = Object.keys(m);
  keys.forEach(function (k, ki) {
    var last = ki === keys.length - 1;
    if (k === 'releases') {
      out += '"releases":{\n';
      var ids = Object.keys(m.releases);
      ids.forEach(function (id, ii) {
        var r = m.releases[id];
        out += JSON.stringify(id) + ':{';
        var rk = Object.keys(r);
        rk.forEach(function (key, jj) {
          var rlast = jj === rk.length - 1;
          if (key === 'assets') {
            out += '\n"assets":[\n';
            r.assets.forEach(function (a, ai) { out += JSON.stringify(a) + (ai < r.assets.length - 1 ? ',' : '') + '\n'; });
            out += ']';
          } else {
            out += '\n' + JSON.stringify(key) + ':' + JSON.stringify(r[key]);
          }
          out += rlast ? '' : ',';
        });
        out += '}' + (ii < ids.length - 1 ? ',' : '') + '\n';
      });
      out += '}';
    } else {
      out += JSON.stringify(k) + ':' + JSON.stringify(m[k]);
    }
    out += last ? '\n' : ',\n';
  });
  out += '}\n';
  return out;
}

if (CHECK) {
  if (!existing) { console.error('CHECK FAILED: ' + path.relative(ROOT, OUT) + ' does not exist. Run the generator.'); process.exit(1); }
  const ex = existing.releases && existing.releases[RELEASE_ID];
  if (!ex) { console.error('CHECK FAILED: release ' + RELEASE_ID + ' is not in ' + path.relative(ROOT, OUT)); process.exit(1); }
  const a = JSON.stringify(ex.assets), b = JSON.stringify(assets);
  if (a !== b || existing.current !== RELEASE_ID) {
    const prev = new Map((ex.assets || []).map(function (x) { return [x.path, x]; }));
    const next = new Map(assets.map(function (x) { return [x.path, x]; }));
    const added = assets.filter(function (x) { return !prev.has(x.path); }).map(function (x) { return x.path; });
    const removed = (ex.assets || []).filter(function (x) { return !next.has(x.path); }).map(function (x) { return x.path; });
    const changed = assets.filter(function (x) { const p = prev.get(x.path); return p && (p.sha256 !== x.sha256 || p.bytes !== x.bytes); }).map(function (x) { return x.path; });
    console.error('CHECK FAILED: inventory is stale for ' + RELEASE_ID + ' (added: ' + added.length + ', removed: ' + removed.length + ', changed: ' + changed.length + ')');
    if (added.length) console.error('  added: ' + added.slice(0, 12).join(', '));
    if (removed.length) console.error('  removed: ' + removed.slice(0, 12).join(', '));
    if (changed.length) console.error('  changed: ' + changed.slice(0, 12).join(', '));
    process.exit(1);
  }
  console.log('CHECK OK: ' + RELEASE_ID + ' · ' + rel.totals.assets + ' assets · ' + rel.totals.bytes + ' bytes · shell ' + rel.totals.shell.assets + '/' + rel.totals.shell.bytes + ' · campaign ' + rel.totals.campaign.assets + '/' + rel.totals.campaign.bytes);
  process.exit(0);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, serializeManifest(manifest));
const byCat = {};
for (const a of assets) byCat[a.category] = (byCat[a.category] || 0) + 1;
console.log('WROTE ' + path.relative(ROOT, OUT));
console.log('release ' + RELEASE_ID + ' · ' + rel.totals.assets + ' assets · ' + rel.totals.bytes + ' bytes');
console.log('  shell    ' + rel.totals.shell.assets + ' assets · ' + rel.totals.shell.bytes + ' bytes');
console.log('  campaign ' + rel.totals.campaign.assets + ' assets · ' + rel.totals.campaign.bytes + ' bytes');
console.log('  categories ' + JSON.stringify(byCat));
console.log('  releases ' + JSON.stringify(summarize(manifest)));
