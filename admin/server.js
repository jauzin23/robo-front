/**
 * Production Static & Proxy Server for VaiVarrer Admin
 * Pure Node.js (zero external runtime dependencies)
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = parseInt(process.env.ADMIN_PORT || process.env.PORT || '3002', 10);
const API_PORT = parseInt(process.env.API_PORT || '3001', 10);
const API_HOST = process.env.API_HOST || '127.0.0.1';
const BUILD_DIR = process.env.BUILD_DIR || path.join(__dirname, 'build');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

function sendError(res, statusCode, message) {
  res.writeHead(statusCode, { 'Content-Type': 'text/plain' });
  return res.end(message);
}

function serveFile(res, filePath, isHead = false) {
  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      return serveSpaFallback(res, isHead);
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isImmutable = filePath.includes(`${path.sep}assets${path.sep}`);
    const cacheControl = isImmutable
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=0, must-revalidate';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': cacheControl,
    });

    if (isHead) {
      return res.end();
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', (streamErr) => {
      console.error('[admin] Stream error:', streamErr);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
      }
      res.end('Internal Server Error');
    });
    stream.pipe(res);
  });
}

function serveSpaFallback(res, isHead = false) {
  const indexPath = path.join(BUILD_DIR, 'index.html');
  fs.stat(indexPath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('404: Not Found (Build files not found)');
    }

    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });

    if (isHead) {
      return res.end();
    }

    fs.createReadStream(indexPath).pipe(res);
  });
}

function proxyRequest(req, res) {
  const proxyReq = http.request(
    {
      hostname: API_HOST,
      port: API_PORT,
      path: req.url,
      method: req.method,
      headers: {
        ...req.headers,
        host: `${API_HOST}:${API_PORT}`,
        'x-forwarded-for': req.socket.remoteAddress || '',
        'x-forwarded-proto': 'http',
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    console.error(`[admin] Proxy error forwarding to ${API_HOST}:${API_PORT}:`, err.message);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
    }
    res.end(JSON.stringify({ error: 'Bad Gateway: backend API unavailable', details: err.message }));
  });

  req.pipe(proxyReq);
}

const server = http.createServer((req, res) => {
  const isHead = req.method === 'HEAD';
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST' && req.method !== 'PUT' && req.method !== 'PATCH' && req.method !== 'DELETE') {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    return res.end('Method Not Allowed');
  }

  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  // 1. Healthcheck endpoint for container monitoring
  if (pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ status: 'ok', service: 'admin', uptime: process.uptime() }));
  }

  // 2. Dynamic runtime environment config injection
  if (pathname === '/env.js') {
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    });
    const apiUrl = (process.env.VITE_API_URL || process.env.API_BASE_URL || '').trim();
    return res.end('window.__ENV__ = ' + JSON.stringify({ apiUrl }) + ';\n');
  }

  // 3. Reverse proxy for API calls (/admin/*, /uploads/*, /health)
  if (pathname.startsWith('/admin') || pathname.startsWith('/uploads/') || pathname === '/health') {
    return proxyRequest(req, res);
  }

  // Only GET and HEAD for static files
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    return res.end('Method Not Allowed');
  }

  // 3. Static files & SPA fallback
  const normalizedPath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
  const candidatePath = path.join(BUILD_DIR, normalizedPath);

  // Check if candidate is inside BUILD_DIR (prevent directory traversal)
  const rel = path.relative(BUILD_DIR, candidatePath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return sendError(res, 403, 'Forbidden');
  }

  fs.stat(candidatePath, (err, stats) => {
    if (!err && stats.isFile()) {
      return serveFile(res, candidatePath, isHead);
    }

    if (!err && stats.isDirectory()) {
      const indexCandidate = path.join(candidatePath, 'index.html');
      return fs.stat(indexCandidate, (idxErr, idxStats) => {
        if (!idxErr && idxStats.isFile()) {
          return serveFile(res, indexCandidate, isHead);
        }
        return serveSpaFallback(res, isHead);
      });
    }

    // File not found -> SPA fallback
    return serveSpaFallback(res, isHead);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[admin] Server listening on http://0.0.0.0:${PORT}`);
  console.log(`[admin] Serving static files from: ${BUILD_DIR}`);
  console.log(`[admin] Forwarding /admin & /uploads requests to: http://${API_HOST}:${API_PORT}`);
});

process.on('SIGINT', () => {
  console.log('[admin] Received SIGINT, shutting down server...');
  server.close(() => process.exit(0));
});

process.on('SIGTERM', () => {
  console.log('[admin] Received SIGTERM, shutting down server...');
  server.close(() => process.exit(0));
});
