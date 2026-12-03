import { createSupabaseAdmin, getUserFromRequest } from '../_utils/supabaseAdmin.js';
import { enforceRateLimit, readJsonBody, sendJson, HttpError } from '../_utils/http.js';
import { getPlusPlan } from '../_utils/plusPlan.js';

const APP_CODE = 'dudukan';

const COUNTRY_ISO_BY_DIAL_CODE = {
  '+225': 'ci',
  '+229': 'bj',
  '+221': 'sn',
  '+223': 'ml',
  '+228': 'tg',
  '+226': 'bf',
  '+227': 'ne',
  '+237': 'cm',
  '+241': 'ga',
};

const PAYMENT_METHOD_LABELS = {
  wave: 'Wave',
  orange: 'Orange Money',
  mtn: 'MTN Mobile Money',
  moov: 'Moov Money',
  card: 'Carte bancaire',
};

class FedaPayApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = 'FedaPayApiError';
    this.status = status;
    this.payload = payload;
  }
}

const getFedaPayErrorMessage = (payload) => {
  if (!payload || typeof payload !== 'object') return '';
  const nestedMessages = [
    payload.message,
    payload.error,
    payload?.errors?.amount,
    payload?.errors?.currency,
    payload?.errors?.customer,
  ].flat().filter(Boolean);

  const message = nestedMessages.find((value) => typeof value === 'string' && value.trim());
  return message ? message.trim() : '';
};

const getFedaPayBaseUrl = () => {
  return getFedaPayEnvironment() === 'live' ? 'https://api.fedapay.com/v1' : 'https://sandbox-api.fedapay.com/v1';
};

const getFedaPayEnvironment = () => {
  return cleanEnvValue(process.env.FEDAPAY_ENVIRONMENT) === 'live' ? 'live' : 'sandbox';
};

const cleanEnvValue = (value) => {
  return typeof value === 'string' ? value.replace(/^\uFEFF/, '').trim() : value;
};

const getFedaPaySecretKey = () => {
  const env = getFedaPayEnvironment();
  const key = env === 'live'
    ? process.env.FEDAPAY_LIVE_SECRET_KEY || process.env.FEDAPAY_SECRET_KEY
    : process.env.FEDAPAY_SANDBOX_SECRET_KEY || process.env.FEDAPAY_SECRET_KEY;
  return cleanEnvValue(key);
};

const getUrlOrigin = (value) => {
  try {
    return value ? new URL(value).origin : null;
  } catch {
    return null;
  }
};

const getAllowedOrigins = (req) => {
  const values = [
    process.env.APP_URL,
    getUrlOrigin(process.env.FEDAPAY_RETURN_URL),
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
    ...(process.env.ALLOWED_APP_ORIGINS || '').split(','),
  ]
    .map(cleanEnvValue)
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    values.push(`http://${req.headers.host}`, `https://${req.headers.host}`);
  }

  return new Set(values);
};

const getTrustedOrigin = (req) => {
  const allowedOrigins = getAllowedOrigins(req);
  const requestOrigin = cleanEnvValue(req.headers.origin);
  if (requestOrigin && allowedOrigins.has(requestOrigin)) return requestOrigin;

  const appUrl = cleanEnvValue(process.env.APP_URL);
  if (appUrl) return new URL(appUrl).origin;

  const vercelUrl = cleanEnvValue(process.env.VERCEL_URL);
  if (vercelUrl) return `https://${vercelUrl}`;

  const host = cleanEnvValue(req.headers.host);
  if (host && process.env.NODE_ENV !== 'production') return `http://${host}`;

  throw new Error('Missing trusted app origin.');
};

const buildReturnUrl = (req) => {
  const origin = getTrustedOrigin(req);
  if (process.env.VERCEL_ENV === 'preview') {
    return `${origin}/?payment=pending`;
  }

  return process.env.FEDAPAY_RETURN_URL || `${origin}/?payment=success`;
};

const splitName = (fullName = '') => {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return {
    firstname: parts[0] || 'Client',
    lastname: parts.slice(1).join(' ') || 'Dudukan',
  };
};

const normalizePhoneNumber = (phoneNumber = '') => phoneNumber.replace(/[^\d+]/g, '').trim();

const buildCustomer = (user, body, firstname, lastname) => {
  const countryIso = COUNTRY_ISO_BY_DIAL_CODE[body?.countryCode];
  const phoneNumber = normalizePhoneNumber(body?.phoneNumber);
  const customer = {
    firstname,
    lastname,
    email: user.email,
  };

  if (phoneNumber && countryIso) {
    customer.phone_number = {
      number: phoneNumber,
      country: countryIso,
    };
  }

  return customer;
};

const fedapayRequest = async (path, options = {}) => {
  const apiKey = getFedaPaySecretKey();
  if (!apiKey) throw new Error(`Missing FedaPay ${getFedaPayEnvironment()} secret key.`);

  const response = await fetch(`${getFedaPayBaseUrl()}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new FedaPayApiError(getFedaPayErrorMessage(payload) || 'FedaPay request failed.', response.status, payload);
  }

  return payload;
};

const extractTransaction = (payload) => {
  return payload?.id
    ? payload
    : payload?.transaction
      || payload?.data?.transaction
      || payload?.data
      || payload?.entity
      || payload?.['v1/transaction']
      || payload?.['v1_transaction']
      || null;
};

const extractToken = (payload) => {
  return payload?.url
    ? payload
    : payload?.token
      ? payload
      : payload?.data
        || payload?.['v1/token']
        || payload?.['v1_token']
        || null;
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  if (!enforceRateLimit(req, res, {
    key: `checkout:${req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown'}`,
    limit: 10,
    windowMs: 60_000,
  })) return;

  try {
    const supabase = createSupabaseAdmin();
    const plan = await getPlusPlan(supabase);
    const { user, error: userError } = await getUserFromRequest(req, supabase);
    if (userError || !user) {
      console.warn('FedaPay checkout rejected session:', {
        code: userError?.code || userError?.name || 'missing_user',
        status: userError?.status || null,
        message: userError?.message || 'No authenticated user returned.',
      });
      return sendJson(res, 401, {
        error: 'Session invalide. Reconnectez-vous puis réessayez.',
        code: 'INVALID_SESSION',
      });
    }

    const { body } = await readJsonBody(req, { maxBytes: 16 * 1024 });
    const returnUrl = buildReturnUrl(req);
    const fullName = user.user_metadata?.full_name || user.email || '';
    const { firstname, lastname } = splitName(fullName);
    const selectedMethod = body?.selectedMethod || null;
    const merchantReference = `DUDUKAN-${Date.now()}-${user.id.slice(0, 8)}`;

    const { data: existingApproved, error: approvedError } = await supabase
      .from('premium_purchases')
      .select('id')
      .eq('user_id', user.id)
      .eq('status', 'approved')
      .like('plan_code', 'lifetime%') // monthly subscribers can renew at any time
      .limit(1)
      .maybeSingle();

    if (approvedError) throw approvedError;
    if (existingApproved) {
      return sendJson(res, 200, { alreadyPremium: true });
    }

    const transactionPayload = await fedapayRequest('/transactions', {
      method: 'POST',
      body: JSON.stringify({
        description: 'Dudukan Plus - abonnement 1 mois',
        amount: plan.amount,
        currency: { iso: plan.currency },
        callback_url: returnUrl,
        merchant_reference: merchantReference,
        custom_metadata: {
          app_code: APP_CODE,
          user_id: user.id,
          plan_code: plan.code,
          product_name: plan.productName,
          return_url: returnUrl,
          payment_method_hint: selectedMethod,
          payment_method_label: PAYMENT_METHOD_LABELS[selectedMethod] || null,
        },
        customer: buildCustomer(user, body, firstname, lastname),
      }),
    });
    const transaction = extractTransaction(transactionPayload);

    if (!transaction?.id) {
      throw new Error('FedaPay transaction id missing.');
    }

    const fedapayId = String(transaction.id);
    const tokenPayload = await fedapayRequest(`/transactions/${fedapayId}/token`, {
      method: 'POST',
    });
    const token = extractToken(tokenPayload);

    if (!token?.url) {
      throw new Error('FedaPay checkout url missing.');
    }

    const { error: insertError } = await supabase.from('premium_purchases').upsert({
      user_id: user.id,
      provider: 'fedapay',
      provider_transaction_id: fedapayId,
      provider_reference: transaction.reference || null,
      amount: plan.amount,
      currency: plan.currency,
      status: transaction.status || 'pending',
      plan_code: plan.code,
      checkout_url: token.url,
      raw_event: {
        transaction: transactionPayload,
        token: tokenPayload,
        merchant_reference: merchantReference,
        selected_method: selectedMethod,
      },
      updated_at: new Date().toISOString(),
    }, {
      onConflict: 'provider_transaction_id',
    });

    if (insertError) throw insertError;

    return sendJson(res, 200, {
      checkoutUrl: token.url,
      transactionId: fedapayId,
      reference: transaction.reference || null,
    });
  } catch (error) {
    console.error('FedaPay checkout error:', error);
    if (error instanceof HttpError) {
      return sendJson(res, error.statusCode, { error: error.message, code: error.code });
    }
    const isFedapayConfigurationError = /Missing FedaPay .* secret key|Missing FEDAPAY_SECRET_KEY/.test(error.message || '');
    const isSupabaseConfigurationError = /Missing Supabase server environment variables|Missing trusted app origin/.test(error.message || '');
    const isFedapayAuthenticationError = /authentification|authentication|unauthorized|invalid api/i.test(error.message || '');
    const isFedapayValidationError = error.name === 'FedaPayApiError' && error.status >= 400 && error.status < 500;
    const isConfigurationError = isFedapayConfigurationError || isSupabaseConfigurationError;

    return sendJson(res, isConfigurationError || isFedapayAuthenticationError ? 503 : isFedapayValidationError ? 422 : 500, {
      error: isFedapayAuthenticationError
        ? "La cle FedaPay du serveur n'est pas acceptee. Verifiez la cle secrete et l'environnement FedaPay dans Vercel."
        : isConfigurationError
          ? "Le paiement est presque pret, mais la configuration serveur n'est pas encore complete."
          : isFedapayValidationError
            ? `FedaPay a refuse la creation du paiement: ${error.message}`
            : "Impossible d'initialiser le paiement. Veuillez reessayer dans un instant.",
      code: isFedapayAuthenticationError
        ? 'FEDAPAY_AUTHENTICATION_ERROR'
        : isSupabaseConfigurationError
          ? 'MISSING_SUPABASE_SERVICE_ROLE_KEY'
          : isFedapayConfigurationError
            ? 'MISSING_FEDAPAY_SECRET_KEY'
            : isFedapayValidationError
              ? 'FEDAPAY_VALIDATION_ERROR'
            : 'CHECKOUT_ERROR',
    });
  }
}
