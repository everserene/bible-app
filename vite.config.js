import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

function swPrecacheManifestPlugin() {
  return {
    name: 'sw-precache-manifest',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist');
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const collected = [];
      const walk = (dir, relBase = '') => {
        if (!fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full, rel);
          } else if (entry.isFile()) {
            if (rel === 'sw.js' || rel.endsWith('.map')) continue;
            if (rel.startsWith('assets/')) {
              collected.push(`./${rel}`);
            }
          }
        }
      };

      walk(distDir);
      collected.sort();

      const swSource = fs.readFileSync(swPath, 'utf8');
      const marker = 'const PRECACHE_ASSETS = [];';
      if (swSource.includes(marker)) {
        const injected = `const PRECACHE_ASSETS = ${JSON.stringify(collected)};`;
        fs.writeFileSync(swPath, swSource.replace(marker, injected), 'utf8');
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), swPrecacheManifestPlugin()],
});
