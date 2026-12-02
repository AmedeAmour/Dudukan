import { sendJson } from '../../api/_utils/http.js';

export default async function handler(req, res) {
  return sendJson(res, 410, {
    error: "Cette action admin a ete desactivee pour proteger les donnees financieres des utilisateurs.",
  });
}
