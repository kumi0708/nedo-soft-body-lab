#!/usr/bin/env node
// 同梱アセット（NeDO 学習済み重み）の整合性検証。
//  1. public/assets/weights の各ファイルのサイズ・SHA-256 がマニフェストと一致すること
//  2. npm パッケージ nedo-web-sim に同梱された同名ファイルとバイト単位で一致すること（改変していないこと）
//  3. dist/ が存在する場合、ビルド成果物にも同じファイルがコピーされていること
// 不一致があれば終了コード 1。
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const weightsDir = join(root, 'public/assets/weights');
const manifestPath = join(weightsDir, 'nedo-2026-12-05.manifest.json');
const pkgDir = join(root, 'node_modules/nedo-web-sim/assets/weights');
const distDir = join(root, 'dist/assets/weights');

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
let failed = 0;
const ok = (m) => console.log(`  ✓ ${m}`);
const ng = (m) => { console.error(`  ✗ ${m}`); failed++; };

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
console.log(`NeDO checkpoint ${manifest.checkpoint} (upstream ${manifest.upstream.repository} @ ${manifest.upstream.commit.slice(0, 12)})`);
for (const [prec, art] of Object.entries(manifest.artifacts)) {
  console.log(`[${prec}] ${art.file}`);
  const file = join(weightsDir, art.file);
  if (!existsSync(file)) { ng('ファイルがありません'); continue; }
  const buf = readFileSync(file);
  buf.byteLength === art.byteLength ? ok(`サイズ ${buf.byteLength} B`) : ng(`サイズ不一致 ${buf.byteLength} != ${art.byteLength}`);
  const h = sha(buf);
  h === art.sha256 ? ok(`SHA-256 ${h}`) : ng(`SHA-256 不一致 ${h} != ${art.sha256}`);
  const pkgFile = join(pkgDir, art.file);
  if (existsSync(pkgFile)) {
    sha(readFileSync(pkgFile)) === h ? ok('nedo-web-sim 同梱ファイルと一致') : ng('nedo-web-sim 同梱ファイルと不一致');
  } else console.log('  - nedo-web-sim 同梱ファイルなし（npm ci 前？）: 比較をスキップ');
  const distFile = join(distDir, art.file);
  if (existsSync(distDir)) {
    existsSync(distFile) && sha(readFileSync(distFile)) === h ? ok('dist/ にも同一ファイルあり') : ng('dist/ のファイルが欠落または不一致');
  }
}
if (failed) { console.error(`\n${failed} 件の不一致があります。`); process.exit(1); }
console.log('\nすべてのアセットを検証しました。');
