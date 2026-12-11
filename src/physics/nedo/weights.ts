// 同梱した学習済み重み（静的アセット）の読み込みとSHA-256検証。
// 出所: zhojyu/nedo checkpoints/2026-12-05.pt を nedo-web-sim@0.5.0 が .nedw に変換したもの（Apache-2.0）。
import manifest from '../../../public/assets/weights/nedo-2026-12-05.manifest.json';

export type WeightPrecision = 'fp32' | 'fp16';

export interface LoadedWeights {
  precision: WeightPrecision;
  url: string;
  fileName: string;
  byteLength: number;
  sha256: string;
  expectedSha256: string;
  verified: boolean;
  paramCount: number;
  checkpoint: string;
  upstreamCommit: string;
  upstreamSha256: string;
  buffer: ArrayBuffer;
}

export const WEIGHTS_MANIFEST = manifest;

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function weightsUrl(precision: WeightPrecision): string {
  const file = manifest.artifacts[precision].file;
  // import.meta.env.BASE_URL でサブパス配信（GitHub Pages）に対応
  return `${import.meta.env.BASE_URL}assets/weights/${file}`;
}

const cache = new Map<WeightPrecision, Promise<LoadedWeights>>();

export function loadBundledWeights(precision: WeightPrecision): Promise<LoadedWeights> {
  const hit = cache.get(precision);
  if (hit) return hit;
  const p = (async () => {
    const url = weightsUrl(precision);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`重みファイルの取得に失敗しました: ${url} (HTTP ${res.status})`);
    const buffer = await res.arrayBuffer();
    const art = manifest.artifacts[precision];
    const sha256 = toHex(await crypto.subtle.digest('SHA-256', buffer));
    const verified = sha256 === art.sha256 && buffer.byteLength === art.byteLength;
    if (!verified) {
      throw new Error(`重みファイルのハッシュが一致しません (${art.file}): expected ${art.sha256}, got ${sha256}`);
    }
    return {
      precision,
      url,
      fileName: art.file,
      byteLength: buffer.byteLength,
      sha256,
      expectedSha256: art.sha256,
      verified,
      paramCount: manifest.network.paramCount,
      checkpoint: manifest.checkpoint,
      upstreamCommit: manifest.upstream.commit,
      upstreamSha256: manifest.upstream.sourceSha256,
      buffer,
    } satisfies LoadedWeights;
  })();
  p.catch(() => cache.delete(precision));
  cache.set(precision, p);
  return p;
}
