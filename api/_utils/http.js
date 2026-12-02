const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cache-Control': 'no-store',
};

export class HttpError extends Error {
  constructor(statusCode, message, code = 'HTTP_ERROR') {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const sendJson = (res, statusCode, payload) => {
  res.statusCode = statusCode;
  Object.entries(securityHeaders).forEach(([name, value]) => {
    res.setHeader(name, value);
  });
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
};

export const readJsonBody = async (req, { maxBytes = DEFAULT_MAX_BODY_BYTES } = {}) => {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) {
      throw new HttpError(413, 'Payload trop volumineux.', 'PAYLOAD_TOO_LARGE');
    }
    chunks.push(buffer);
  }

  const rawBody = Buffer.concat(chunks).toString('utf8');
  if (!rawBody) return { rawBody: '', body: {} };

  try {
    return { rawBody, body: JSON.parse(rawBody) };
  } catch {
    throw new HttpError(400, 'JSON invalide.', 'INVALID_JSON');
  }
};

const buckets = new Map();

const getClientIp = (req) => {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (firstForwarded || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
};

export const rateLimit = (req, {
  key = getClientIp(req),
  limit = 60,
  windowMs = 60_000,
} = {}) => {
  const now = Date.now();
  const bucketKey = String(key || getClientIp(req));
  const current = buckets.get(bucketKey);

  if (!current || current.resetAt <= now) {
    buckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: Math.max(0, limit - 1), resetAt: now + windowMs };
  }

  current.count += 1;
  if (current.count > limit) {
    return { ok: false, remaining: 0, resetAt: current.resetAt };
  }

  return { ok: true, remaining: Math.max(0, limit - current.count), resetAt: current.resetAt };
};

export const enforceRateLimit = (req, res, options) => {
  const result = rateLimit(req, options);
  if (result.ok) return true;

  res.setHeader('Retry-After', String(Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000))));
  sendJson(res, 429, { error: 'Trop de requetes. Reessayez dans un instant.', code: 'RATE_LIMITED' });
  return false;
};
