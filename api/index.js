/**
 * Vercel Serverless Function — /api/ask සහ /api/health
 * දේශීය සේවාදායකය (server.js) භාවිත කරන එකම lib/server.js අධ්‍යයනය මෙහිද භාවිත වේ.
 *
 * Vercel හි පවතින env vars ස්වයංක්‍රීයව process.env තුළ ඇත.
 * Vercel Dashboard → Settings → Environment Variables වෙතින් පහත අගයන් යොදන්න:
 *   GEMINI_API_KEY   (අවශ්‍ය)
 *   GEMINI_MODEL     (අවශ්‍ය නැත — පෙරනිමි: gemini-flash-lite-latest)
 *   TRUST_PROXY=1    (අවශ්‍ය නැත — Vercel හි ස්වයංක්‍රීයව සක්‍රීය වේ)
 *   RATE_MAX         (අවශ්‍ය නැත — Vercel හි පෙරනිමි 8)
 */
import { createApp } from "../lib/server.js";
import { askDharma } from "../lib/ai.js";

// Vercel/serverless පරිසරයක එක් එක් instance තුළ වෙන වෙනම ක්‍රියාත්මක වේ
const env = {
  TRUST_PROXY: "1",
  RATE_MAX: "8",
  ...process.env,
  VERCEL: "1",
};

const app = createApp({ askDharma, env });

export default function handler(req, res) {
  return app(req, res);
}
