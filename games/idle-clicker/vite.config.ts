import { defineConfig } from 'vite';
// base './' so the built folder can be zipped and uploaded to any web game portal.
export default defineConfig({ base: './', build: { target: 'es2020' }, test: { environment: 'node' } } as any);
