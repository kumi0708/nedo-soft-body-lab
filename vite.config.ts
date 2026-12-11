import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

/**
 * nedo-web-sim 本体が静的 import する「全重み base64 埋め込みモジュール」（約 5.4 MB）を、
 * 呼ばれたら明示的に失敗するスタブへ差し替える。本アプリは検証済み .nedw を常に明示的に渡すため未使用。
 * 詳細は src/physics/nedo/embeddedWeightsStub.ts と docs/NEDO_INTEGRATION.md を参照。
 */
function stripEmbeddedNedoWeights(): Plugin {
  const stub = fileURLToPath(new URL('./src/physics/nedo/embeddedWeightsStub.ts', import.meta.url));
  return {
    name: 'strip-embedded-nedo-weights',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === './weights/index.js' && importer && /nedo-web-sim[\\/]dist[\\/]index\.js$/.test(importer)) return stub;
      return null;
    },
  };
}

// GitHub Pages のサブパス配信に対応するため、base は環境変数で上書き可能にする。
// 例: BASE_PATH=/nedo-soft-body-lab/ npm run build
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  plugins: [react(), stripEmbeddedNedoWeights()],
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        main: 'index.html',
        probe: 'probe.html',
      },
    },
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
});
