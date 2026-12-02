import http from 'node:http';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';

const loadEnvFile = (path, { override = false } = {}) => {
  const loadedKeys = new Set();
  if (!fs.existsSync(path)) return loadedKeys;
  const lines = fs.readFileSync(path, 'utf8').split(/\r?\n/);
  lines.forEach((line) => {
    if (!/^[A-Za-z_][A-Za-z0-9_]*=/.test(line)) return;
    const index = line.indexOf('=');
    const key = line.slice(0, index);
    const value = line.slice(index + 1).replace(/^"|"$/g, '');
    if ((override || !process.env[key]) && value) {
      process.env[key] = value;
      loadedKeys.add(key);
    }
  });
  return loadedKeys;
};

const mode = process.env.DEV_MODE || process.env.VITE_MODE || 'development';

loadEnvFile('.env');
loadEnvFile('.env.local');
loadEnvFile(`.env.${mode}`);
const modeLocalKeys = loadEnvFile(`.env.${mode}.local`, { override: true });
const vercelModeKeys = loadEnvFile(`.vercel/.env.${mode}.local`, { override: true });

if (mode !== 'development') {
  const hasModeServiceRole = modeLocalKeys.has('SUPABASE_SERVICE_ROLE_KEY') || vercelModeKeys.has('SUPABASE_SERVICE_ROLE_KEY');
  if (!hasModeServiceRole) {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
}

const port = Number(process.env.DEV_PORT || 5174);
const vite = await createViteServer({
  mode,
  server: { middlewareMode: true },
  appType: 'spa',
});

const sendError = (res, statusCode, message) => {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ error: message }));
};

const parseQuery = (url) => Object.fromEntries(new URL(url, `http://localhost:${port}`).searchParams.entries());

const apiRoutes = {
  '/api/admin/diagnose': '../server/admin/diagnose.js',
  '/api/admin/repair-savings-category': '../server/admin/repair-savings-category.js',
  '/api/admin/sync-savings': '../server/admin/sync-savings.js',
  '/api/admin/grant-plus': '../server/admin/grant-plus.js',
  '/api/admin/revoke-plus': '../server/admin/revoke-plus.js',
  '/api/admin/delete-user': '../server/admin/delete-user.js',
  '/api/admin/app-settings': '../server/admin/app-settings.js',
  '/api/admin/stats': '../server/admin/stats.js',
  '/api/admin/account-access': '../server/admin/account-access.js',
  '/api/activity/open': '../api/activity/open.js',
  '/api/fedapay/create-checkout': '../api/fedapay/create-checkout.js',
  '/api/fedapay/confirm-return': '../api/fedapay/confirm-return.js',
  '/api/fedapay/webhook': '../api/fedapay/webhook.js',
};

const server = http.createServer(async (req, res) => {
  const path = new URL(req.url, `http://localhost:${port}`).pathname;
  const route = apiRoutes[path];

  if (route) {
    try {
      req.query = parseQuery(req.url);
      const mod = await import(`${route}?t=${Date.now()}`);
      await mod.default(req, res);
    } catch (error) {
      sendError(res, 500, error.message || 'Local API error.');
    }
    return;
  }

  vite.middlewares(req, res);
});

server.listen(port, () => {
  console.log(`Dudukan local with API (${mode}) ready at http://localhost:${port}`);
});
