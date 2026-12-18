import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PUBLIC_DIR = path.join(__dirname, 'public');
export const APP_VERSION = '2.1.0';

const ESSENTIAL_DISK_ASSETS = [
  'index.html',
  'style.css',
  'zen-core.js',
  'script.js',
  'sw.js',
  'manifest.json',
  'Nevera-Regular.otf',
  'Alexana.woff',
  'favicon.ico',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png'
];

export const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob:",
    "connect-src 'self' https: http:",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), usb=(), bluetooth=()',
  'Cross-Origin-Resource-Policy': 'same-origin'
};

export function checkLocalDiskAssets() {
  const missing = [];
  for (const rel of ESSENTIAL_DISK_ASSETS) {
    if (!fs.existsSync(path.join(PUBLIC_DIR, rel))) {
      missing.push(rel);
    }
  }
  return {
    total: ESSENTIAL_DISK_ASSETS.length,
    available: ESSENTIAL_DISK_ASSETS.length - missing.length,
    missing,
    ready: missing.length === 0
  };
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    Object.entries(SECURITY_HEADERS).forEach(([headerName, headerValue]) => {
      res.setHeader(headerName, headerValue);
    });
    next();
  });

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return res.status(405).json({
        error: 'Method Not Allowed',
        allowed: ['GET', 'HEAD']
      });
    }
    return next();
  });

  app.get('/api/health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.status(200).json({
      status: 'ok',
      service: 'autai-zen-aod',
      version: APP_VERSION,
      probe: 'http-rtt',
      localServer: true,
      timestamp: new Date().toISOString()
    });
  });

  app.get('/api/diagnostics', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const assets = checkLocalDiskAssets();
    res.status(200).json({
      app: 'Autai-_- Zen AOD',
      version: APP_VERSION,
      localServer: true,
      offlineCapable: assets.ready,
      nodeVersion: process.version,
      uptimeSec: Math.round(process.uptime()),
      assets,
      timestamp: new Date().toISOString()
    });
  });

  app.use('/api', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'Not Found' });
  });

  app.get('/sw.js', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Service-Worker-Allowed', '/');
    res.sendFile(path.join(PUBLIC_DIR, 'sw.js'), (err) => (err ? next(err) : undefined));
  });

  app.get('/manifest.json', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/manifest+json');
    res.sendFile(path.join(PUBLIC_DIR, 'manifest.json'), (err) => (err ? next(err) : undefined));
  });

  app.use(express.static(PUBLIC_DIR, {
    dotfiles: 'ignore',
    fallthrough: true
  }));

  app.get('*', (req, res, next) => {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'), (err) => (err ? next(err) : undefined));
  });

  app.use((err, req, res, _next) => {
    const status = err && typeof err.status === 'number' && err.status >= 400 && err.status < 600
      ? err.status
      : 500;
    if (res.headersSent) {
      return;
    }
    res.status(status).json({
      error: status === 404 ? 'Not Found' : 'Internal Server Error'
    });
  });

  return app;
}

const isMainEntry = () => {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === __filename;
  }
};

if (isMainEntry()) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '0.0.0.0';
  const app = createApp();
  const server = app.listen(PORT, HOST, () => {
    console.log(`Autai-_- Zen AOD local server running on http://${HOST}:${PORT}`);
  });

  const gracefulShutdown = (signal) => {
    console.log(`Received ${signal}; shutting down local server cleanly...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => {
      process.exit(1);
    }, 5000).unref();
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}
