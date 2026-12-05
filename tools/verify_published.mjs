// tools/verify_published.mjs
// Single source of truth for "is this work published?".
// Publication is judged ONLY by a verified check against a live source:
//   - static catalog: https://filmko-main.web.app/cat/index.json (titles[].id)
//   - Firestore titles collection (when readable)
// moved.txt is an INPUT (a claim), never evidence. Every report reads state/published_verified.json.
// Node 20+, no dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { fsToken, fsClient } from './fs.mjs';

const GH = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
const REPO = process.env.GITHUB_REPOSITORY || 'aaaaaaaaaaaaaana-tech/filmko-jobs';
const STATIC_URL = process.env.STATIC_INDEX || 'https://filmko-main.web.app/cat/index.json';
const OUT_DIR = 'state';
const OUT = path.join(OUT_DIR, 'published_verified.json');

async function gh(url) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${GH}`, Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}

// ---- 1. claims: moved.txt (the list of publish attempts that claimed success)
let moved = [];
let movedStatus = 'ok';
try {
  const rel = await gh(`https://api.github.com/repos/${REPO}/releases/tags/moved`);
  const asset = (rel.assets || []).find((a) => a.name === 'moved.txt');
  if (!asset) movedStatus = 'no moved.txt asset';
  else {
    const t = await (await fetch(asset.browser_download_url, { cache: 'no-store' })).text();
    moved = [...new Set(t.split('\n').map((s) => s.trim()).filter(Boolean))];
  }
} catch (e) { movedStatus = String(e.message).slice(0, 120); }

// ---- 2. static catalog (live)
let staticIds = [];
let staticStatus = 'ok';
try {
  const j = await (await fetch(STATIC_URL, { cache: 'no-store' })).json();
  staticIds = (j.titles || []).map((t) => t.id).filter(Boolean);
  staticStatus = `ok:${staticIds.length}`;
} catch (e) { staticStatus = `error:${String(e.message).slice(0, 80)}`; }
const S = new Set(staticIds);

// ---- 3. firestore titles (live, when readable)
let fsIds = [];
let fsStatus = 'not_configured';
if (process.env.FIREBASE_SA) {
  try {
    const { token, project } = await fsToken(process.env.FIREBASE_SA);
    const c = fsClient(token, project);
    const docs = await c.listDocs('titles', 300);
    fsIds = docs.map((d) => String(d.name || '').split('/').pop()).filter(Boolean);
    fsStatus = `ok:${fsIds.length}`;
  } catch (e) { fsStatus = `error:${String(e.message).slice(0, 80)}`; }
}
const F = new Set(fsIds);

// ---- 4. verified status per id
const base = [...new Set([...moved, ...staticIds, ...fsIds])].sort();
const rows = base.map((id) => ({
  id,
  moved: moved.includes(id),
  in_static: S.has(id),
  in_firestore: F.has(id),
  verified: S.has(id) || F.has(id),
}));
const verified = rows.filter((r) => r.verified).map((r) => r.id);
const missingStatic = rows.filter((r) => r.verified && !r.in_static).map((r) => r.id);
const claimedNotVerified = rows.filter((r) => r.moved && !r.verified).map((r) => r.id);
const verifiedNotClaimed = rows.filter((r) => r.verified && !r.moved).map((r) => r.id);

const out = {
  verified_at: new Date().toISOString(),
  rule: 'published = id present in live /cat/index.json OR in Firestore titles. moved.txt is a claim only.',
  sources: { moved: movedStatus, static: staticStatus, firestore: fsStatus },
  counts: {
    moved_lines: moved.length,
    static_titles: staticIds.length,
    firestore_titles: fsIds.length,
    verified: verified.length,
    claimed_but_not_verified: claimedNotVerified.length,
    verified_missing_from_static: missingStatic.length,
    verified_not_in_moved: verifiedNotClaimed.length,
  },
  verified,
  claimed_but_not_verified: claimedNotVerified,
  verified_missing_from_static: missingStatic,
  verified_not_in_moved: verifiedNotClaimed,
  rows,
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out.counts, null, 1));
console.log('sources', JSON.stringify(out.sources));
if (claimedNotVerified.length) console.log('claimed but NOT verified:', claimedNotVerified.slice(0, 40).join(' '));
if (missingStatic.length) console.log('verified but missing from static:', missingStatic.slice(0, 40).join(' '));
