import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

const CITIES_DIR = path.resolve(__dirname, 'data/cities');
const MASTER_FILE = path.join(CITIES_DIR, 'index.json');

interface CityFileSummary {
  id: string;
  name: string;
  country: string;
  featuredLandmarkId: string;
  landmarkCount: number;
  file: string;
}

function syncMasterCityManifest(): void {
  if (!fs.existsSync(CITIES_DIR)) return;

  const files = fs
    .readdirSync(CITIES_DIR)
    .filter((f) => f.endsWith('.json') && f !== 'index.json')
    .sort();

  const cities: CityFileSummary[] = [];

  for (const file of files) {
    const raw = fs.readFileSync(path.join(CITIES_DIR, file), 'utf-8');
    const data = JSON.parse(raw) as {
      id: string;
      name: string;
      country: string;
      featuredLandmarkId?: string;
      landmarks?: unknown[];
    };

    cities.push({
      id: data.id,
      name: data.name,
      country: data.country,
      featuredLandmarkId: data.featuredLandmarkId ?? '',
      landmarkCount: Array.isArray(data.landmarks) ? data.landmarks.length : 0,
      file: `/data/cities/${file}`,
    });
  }

  const manifest = {
    count: cities.length,
    cities,
  };

  fs.writeFileSync(MASTER_FILE, `${JSON.stringify(manifest, null, 2)}\n`, 'utf-8');
}

function cityDataPlugin(): Plugin {
  return {
    name: 'world-tour-city-data',
    buildStart() {
      syncMasterCityManifest();
    },
    configureServer(server) {
      syncMasterCityManifest();

      // Re-sync master index.json whenever a city JSON is added, edited, or deleted
      server.watcher.add(CITIES_DIR);
      server.watcher.on('all', (_event, filePath) => {
        if (
          filePath.startsWith(CITIES_DIR) &&
          filePath.endsWith('.json') &&
          path.basename(filePath) !== 'index.json'
        ) {
          syncMasterCityManifest();
        }
      });

      // Serve /data/cities/*.json directly from data/cities/
      server.middlewares.use('/data/cities', (req, res, next) => {
        const reqPath = (req.url ?? '/').split('?')[0];
        const fileName = path.basename(reqPath);
        const fullPath = path.join(CITIES_DIR, fileName);

        if (fileName.endsWith('.json') && fs.existsSync(fullPath)) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(fs.readFileSync(fullPath, 'utf-8'));
          return;
        }
        next();
      });
    },
    closeBundle() {
      syncMasterCityManifest();
      const outDir = path.resolve(__dirname, 'dist/data/cities');
      fs.mkdirSync(outDir, { recursive: true });
      for (const file of fs.readdirSync(CITIES_DIR)) {
        if (file.endsWith('.json')) {
          fs.copyFileSync(path.join(CITIES_DIR, file), path.join(outDir, file));
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), cityDataPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('vite/preload-helper')) {
            return 'preload-helper';
          }
          if (id.includes('/node_modules/three/')) {
            return 'vendor-three';
          }
          if (id.includes('/node_modules/3d-tiles-renderer/')) {
            return 'vendor-3d-tiles';
          }
        },
      },
    },
  },
});
