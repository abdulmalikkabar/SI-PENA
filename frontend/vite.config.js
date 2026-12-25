import { defineConfig, loadEnv } from 'vite';
import { resolveGasUrl } from './lib/gasUrl.js';

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), ['VITE_GAS_URL', 'GAS_BRIDGE_URL']);
  const url = resolveGasUrl(env);
  if (command === 'build' && process.env.VERCEL === '1' && !url) {
    throw new Error('Periksa VITE_GAS_URL atau GAS_BRIDGE_URL di Vercel. Gunakan URL Web App Google Apps Script yang berakhir dengan /exec.');
  }
  return {
    define: { 'import.meta.env.VITE_GAS_URL': JSON.stringify(url) },
    build: {
      target: 'es2022',
      outDir: 'dist',
      sourcemap: false
    },
    server: {
      port: 5173,
      strictPort: false
    }
  };
});
