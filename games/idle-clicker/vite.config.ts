import { defineConfig } from 'vite';
// base './' so the built folder can be zipped and uploaded to any web game portal.
// Portal SDKs are added only to portal-specific builds: `vite build --mode crazygames`.
// (Poki: use the script tag Poki gives you in its developer portal; not added here because it is unverified.)
const SDK_SRC: Record<string, string> = {
  crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
};
export default defineConfig(({ mode }) => ({
  base: './',
  build: { target: 'es2020' },
  test: { environment: 'node' },
  plugins: [{
    name: 'portal-sdk',
    // head-prepend: the classic SDK script runs before the deferred game module.
    transformIndexHtml: () => (SDK_SRC[mode] ? [{ tag: 'script', attrs: { src: SDK_SRC[mode] }, injectTo: 'head-prepend' as const }] : []),
  }],
}) as any);
