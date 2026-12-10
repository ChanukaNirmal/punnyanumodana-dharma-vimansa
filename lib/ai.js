/**
 * AI සේවා සම්බන්ධතාවය (Provider abstraction).
 *
 * Google Gemini සහ OpenAI-අනුකූල සේවා (OpenAI, DeepSeek, OpenRouter...) යන දෙකම
 * එකම output ව්‍යූහයක් (structured JSON) ලෙස ලබා දේ.
 */
import { BASE_SYSTEM_PROMPT, buildUserPrompt } from "./prompt.js";

/**
 * පෙරනිමි Gemini ආකෘතිය.
 * - "latest" alias වලට වඩා නිශ්චිතව දැක්වෙන ආකෘතියක් භාවිත කරයි (වේගය හා ලබා ගැනීමේ හැකියාව ස්ථාවර).
 * - Google විසින් ආකෘතියක් ඉවත් කළ විට (404 "no longer available") හෝ
 *   තාවකාලිකව කාර්යබහුල වූ විට (503) fallback ලැයිස්තුව ස්වයංක්‍රීයව උත්සාහ කරයි.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-flash-lite-latest";

/** fallback ලැයිස්තුව (පිළිවෙලට) — පළමුව වේගවත්, විශ්වාසදායක ආකෘති */
const GEMINI_MODEL_FALLBACKS = ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-3.6-flash", "gemini-3.5-flash"];

export class AiError extends Error {
  /** @param {{status?: number, public?: boolean, code?: string, detail?: string, upstreamStatus?: number}} [opts] */
  constructor(message, { status = 502, public: isPublic = false, code = "", detail = "", upstreamStatus = 0 } = {}) {
    super(message);
    this.name = "AiError";
    this.status = status;
    this.public = isPublic;
    this.upstreamStatus = upstreamStatus;
    this.code = code;
    this.detail = detail;
  }
}

/** ප්‍රතිදානයෙන් පිළිතුරු ව්‍යූහය */
const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    in_scope: { type: "boolean", description: "ප්‍රශ්නය ධර්මයට අදාළ නම් true" },
    title: { type: "string" },
    answer: { type: "string" },
    key_points: { type: "array", items: { type: "string" } },
    sources: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, ref: { type: "string" }, note: { type: "string" } },
        required: ["name", "ref"],
      },
    },
    practice: { type: "array", items: { type: "string" } },
  },
  required: ["in_scope", "title", "answer", "key_points", "sources", "practice"],
};

const TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 55000;

/** පරිසර විචල්‍ය අනුව සක්‍රීය සේවාව → { provider, apiKey, model, baseUrl } */
export function resolveAiConfig(env = process.env) {
  if (env.AI_MOCK === "1") return { provider: "mock", model: "mock" };
  const explicit = (env.AI_PROVIDER || "").trim().toLowerCase();
  const geminiKey = (env.GEMINI_API_KEY || "").trim();
  const openaiKey = (env.OPENAI_API_KEY || "").trim();
  let provider = explicit;
  if (!provider) provider = geminiKey ? "gemini" : openaiKey ? "openai" : "";
  if (provider === "gemini" && geminiKey) {
    return { provider: "gemini", apiKey: geminiKey, model: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL };
  }
  if (provider === "openai" && openaiKey) {
    return {
      provider: "openai",
      apiKey: openaiKey,
      model: env.OPENAI_MODEL || "gpt-4o-mini",
      baseUrl: (env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, ""),
    };
  }
  return { provider: "", model: "" };
}

/**
 * ප්‍රශ්නය AI සේවාවට යවා පිළිතුරු ලබා ගැනීම.
 * @returns {Promise<object>} answer object
 */
export async function askDharma(question, config = resolveAiConfig()) {
  const userPrompt = buildUserPrompt(question);
  if (config.provider === "mock") return mockAnswer();
  if (config.provider === "gemini") return callGemini(config, userPrompt);
  if (config.provider === "openai") return callOpenAI(config, userPrompt);
  throw new AiError("AI සේවාව සකසා නොමැත (GEMINI_API_KEY අගය පරීක්ෂා කරන්න).", { status: 503 });
}

async function fetchJson(url, options, label) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) {
      const brief = text.slice(0, 400).replace(/\s+/g, " ");
      throw new AiError(label + " ඉල්ලීම අසාර්ථක විය (" + res.status + "): " + brief, {
        status: res.status === 401 || res.status === 403 ? 503 : res.status,
        upstreamStatus: res.status,
        code: res.status === 401 || res.status === 403 ? "credentials_rejected" : res.status === 429 ? "quota_exceeded" : "ai_http_" + res.status,
        detail: "HTTP " + res.status + " · " + brief.slice(0, 180),
      });
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new AiError(label + " වෙතින් වලංගු පිළිතුරක් ලැබුණේ නැත.");
    }
  } catch (err) {
    if (err instanceof AiError) throw err;
    if (err && err.name === "AbortError") throw new AiError("AI පිළිතුර ලබා ගැනීමට දිගු වේලාවක් ගත විය. නැවත උත්සාහ කරන්න.", { status: 504, public: true });
    throw new AiError("AI සේවාව සම්බන්ධ කරගැනීමේ දෝෂයක් ඇති විය.");
  } finally {
    clearTimeout(timer);
  }
}

async function generateWithModel(config, userPrompt) {
  const base = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(config.model);
  const body = {
    systemInstruction: { parts: [{ text: BASE_SYSTEM_PROMPT }] },
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: 0.65,
      topP: 0.95,
      maxOutputTokens: 4096,
      responseMimeType: "application/json",
      responseSchema: ANSWER_SCHEMA,
    },
    safetySettings: [
      { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_ONLY_HIGH" },
      { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_ONLY_HIGH" },
      { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_ONLY_HIGH" },
      { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_ONLY_HIGH" },
    ],
  };
  const budgetRaw = config.env?.GEMINI_THINKING_BUDGET ?? process.env.GEMINI_THINKING_BUDGET;
  const budget = Number(budgetRaw);
  // lite ආකෘති thinkingConfig පිළිගන්නේ නැත (400 INVALID_ARGUMENT), එබැවින් ඒවායේ යොදන්නේ නැත.
  const thinkingSupported = budgetRaw !== undefined && budgetRaw !== "" && Number.isFinite(budget) && !/lite/i.test(config.model);
  if (thinkingSupported) body.generationConfig.thinkingConfig = { thinkingBudget: Math.max(0, budget) };

  const send = (withThinking) => {
    const payload = { ...body, generationConfig: { ...body.generationConfig } };
    if (!withThinking) delete payload.generationConfig.thinkingConfig;
    return fetchJson(
      base + ":generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey },
        body: JSON.stringify(payload),
      },
      "Gemini"
    );
  };

  let data;
  try {
    data = await send(thinkingSupported);
  } catch (err) {
    // thinkingConfig ආකෘතියට නොගැළපේ නම් එය ඉවත් කර නැවත උත්සාහ කරයි.
    if (thinkingSupported && err instanceof AiError && err.status === 400 && /INVALID_ARGUMENT/i.test(err.message)) {
      data = await send(false);
    } else {
      throw err;
    }
  }
  return parseModelJson(extractGeminiText(data));
}

/** ආකෘතිය 404 "no longer available" නම් ඊළඟට පැවති ආකෘති උත්සාහ කරයි. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Gemini ආකෘතියක් හරහා පිළිතුරු ලබා ගැනීම.
 *
 * Google හි නොමිලේ මට්ටමේ ආකෘති වේලාවෙන් වේලාවට "high demand" (503) හෝ
 * quota (429) දෝෂ ලබා දේ; ඇතැම් ආකෘති සම්පූර්ණයෙන්ම ඉවත් කර ඇත (404).
 * එබැවින්: වෙනස් ආකෘති ගණනාවක් හරහා උත්සාහ කර, තාවකාලික දෝෂයක දී එක් වරක් නැවත උත්සාහ කරයි.
 */
async function callGemini(config, userPrompt) {
  const order = [config.model];
  for (const m of GEMINI_MODEL_FALLBACKS) if (!order.includes(m)) order.push(m);

  const deadline = Date.now() + Math.min(TIMEOUT_MS, 45000);
  const attempts = [];
  let lastErr;

  for (const model of order) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (Date.now() > deadline) break;
      try {
        const answer = await generateWithModel({ ...config, model }, userPrompt);
        config.model = model; // සැබවින්ම භාවිතා කළ ආකෘතිය
        return answer;
      } catch (err) {
        lastErr = err;
        if (!(err instanceof AiError)) throw err;
        const text = String(err.message || "") + " " + (err.detail || "");
        const retired = err.status === 404 && /no longer available/i.test(text);
        const transient =
          err.code !== "credentials_rejected" && (err.status === 503 || err.status === 429 || err.status === 504);
        // ව්‍යූහ දෝෂ (අසම්පූර්ණ JSON) — වෙනත් ආකෘතියක් මගින් සාර්ථක විය හැක
        const malformed = !err.code && /ව්‍යූහ|වලංගු/.test(text);
        attempts.push(model + ":" + (err.code || err.status) + (malformed ? ":json" : ""));
        if (retired) break; // ඉවත් කළ ආකෘතිය — නැවත උත්සාහ කරන්නේ නැත
        if (!transient && !malformed) {
          err.attempts = attempts;
          throw err;
        }
        if (attempt === 0 && Date.now() + 900 < deadline) await sleep(700);
      }
    }
  }

  if (lastErr instanceof AiError) lastErr.attempts = attempts;
  throw lastErr || new AiError("AI පිළිතුරක් ලබා ගැනීමට නොහැකි විය.", { status: 503, code: "ai_unavailable" });
}

function extractGeminiText(data) {
  const cand = data?.candidates?.[0];
  const parts = cand?.content?.parts || [];
  const text = parts.map((p) => p?.text || "").join("");
  if (!text.trim()) {
    const reason = cand?.finishReason || "UNKNOWN";
    if (reason === "MAX_TOKENS" || reason === "RECITATION") {
      throw new AiError("පිළිතුර සකසා ගැනීමට නොහැකි විය. කරුණාකර ප්‍රශ්නය කෙටියෙන් නැවත අසන්න.", {
        status: 422,
        public: true,
        code: "answer_truncated",
      });
    }
    if (reason === "SAFETY" || reason === "PROHIBITED_CONTENT" || reason === "BLOCKLIST") {
      throw new AiError("මෙම ප්‍රශ්නයට පිළිතුරක් සකසා ගැනීමට නොහැකි විය. කරුණාකර ප්‍රශ්නය වෙනත් ආකාරයකින් අසන්න.", { status: 422, public: true });
    }
    throw new AiError("AI පිළිතුරක් ලබා ගැනීමට නොහැකි විය (" + reason + ").", { status: 502, public: true });
  }
  return text;
}

async function callOpenAI(config, userPrompt) {
  const body = {
    model: config.model,
    temperature: 0.65,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: BASE_SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
  };
  const data = await fetchJson(
    config.baseUrl + "/chat/completions",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.apiKey },
      body: JSON.stringify(body),
    },
    "AI සේවාව"
  );
  const msg = data?.choices?.[0]?.message;
  let text = msg?.content || "";
  if (Array.isArray(text)) text = text.map((c) => c?.text || "").join("");
  if (!text.trim()) throw new AiError("AI පිළිතුරක් ලබා ගැනීමට නොහැකි විය.");
  return parseModelJson(text);
}

/** මාදිලිය (model) වෙතින් ලැබුණු පෙළ JSON කොටසක් ලෙස විග්‍රහ කිරීම */
export function parseModelJson(text) {
  let raw = String(text || "").trim();
  raw = raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start === -1 || end <= start) throw new AiError("AI පිළිතුර වලංගු ව්‍යූහයක නොවේ. නැවත උත්සාහ කරන්න.");
    try {
      obj = JSON.parse(raw.slice(start, end + 1));
    } catch {
      throw new AiError("AI පිළිතුර වලංගු ව්‍යූහයක නොවේ. නැවත උත්සාහ කරන්න.");
    }
  }
  return normalizeAnswer(obj);
}

/**
 * සිංහල නොවන ඉන්දියානු අක්ෂර (දෙවනාගරි, දෙමළ, ගුජරාටි, මලයාලම්...) ඉවත් කරයි.
 * AI ආකෘති සිංහල ලියද්දී වෙනත් අක්ෂර මිශ්‍ර කිරීම වළක්වා ගැනීමට.
 */
const FOREIGN_SCRIPT = /[\u0900-\u0CFF\u0E00-\u0E7F]/;
const FOREIGN_SCRIPT_ALL = /[\u0900-\u0CFF\u0E00-\u0E7F]/g;

export function sanitizeSinhala(text) {
  if (typeof text !== "string") return "";
  if (!FOREIGN_SCRIPT.test(text)) return text;
  const cleaned = text
    .replace(FOREIGN_SCRIPT_ALL, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([.,!?;:])/g, "$1")
    .replace(/\n{3,}/g, "\n\n");
  return cleaned.trim();
}

/** AI ප්‍රතිදානය ආරක්ෂිත, පෙරනිමි අගයන් සහිත ව්‍යූහයකට පත් කිරීම */
export function normalizeAnswer(obj) {
  if (!obj || typeof obj !== "object") throw new AiError("AI පිළිතුර වලංගු ව්‍යූහයක නොවේ.");
  const str = (v, max = 8000) => (typeof v === "string" ? sanitizeSinhala(v.trim()).slice(0, max) : "");
  const arr = (v, max = 8) => (Array.isArray(v) ? v.map((x) => str(typeof x === "string" ? x : "")).filter(Boolean).slice(0, max) : []);
  const inScope = obj.in_scope !== false && obj.in_scope !== "false";
  const answer = str(obj.answer, 12000);
  if (!answer) throw new AiError("AI පිළිතුරක් ලබා ගැනීමට නොහැකි විය. නැවත උත්සාහ කරන්න.");
  return {
    inScope,
    title: str(obj.title, 120) || (inScope ? "ධර්ම පිළිතුර" : "ධර්ම පරාසයෙන් බැහැර"),
    answer,
    keyPoints: arr(obj.key_points),
    sources: (Array.isArray(obj.sources) ? obj.sources : [])
      .filter((s) => s && typeof s === "object")
      .map((s) => ({ name: str(s.name, 160), ref: str(s.ref, 160), note: str(s.note, 240) }))
      .filter((s) => s.name || s.ref)
      .slice(0, 5),
    practice: arr(obj.practice, 5),
  };
}

const MOCK_ANSWERS = {
  default: {
    in_scope: true,
    title: "දුක සහ ඒ සඳහා මාර්ගය (නිදර්ශන ප්‍රකාරය)",
    answer:
      "නමො බුද්ධාය. ඔබ අසන ප්‍රශ්නය ගැඹුරු, එහෙත් ධර්මයේ අර්ථයෙන් වටහා ගත හැකි එකකි.\n\n" +
      "භාග්‍යවතුන් වහන්සේ ධම්මචක්කප්පවත්තන සූත්‍රයේ දැක්වූ පරිදි, දුක ඇති වන්නේ අවබෝධයකින් තොරව කෙලෙස් වැඩීම නිසා ය; එහෙත් දුක නිම කිරීමට ආර්ය අෂ්ටාංගික මාර්ගය ඇත. ඔබ අද කළ හැකි කුඩා පියවර වන්නේ තත්ත්වය නොවේගෙන, නිශ්ශබ්දව එය නිරීක්ෂණය කිරීම ය.\n\n" +
      "මෙය නිදර්ශන ප්‍රතිදානයකි. GEMINI_API_KEY යතුර සකසා ඇත්නම්, ඒ වෙනුවට සැබෑ ධර්ම පිළිතුරක් ලැබෙනු ඇත.",
    key_points: ["දුක ඇති වීමට හේතුවක් හා නිමාවට මාර්ගයක් දෙකම ඇත", "සිහිය (සති) හා සමාධිය මූලික පියවරයි"],
    sources: [{ name: "ධම්මචක්කප්පවත්තන සූත්‍රය", ref: "සංයුත්ත නිකාය · SN 56.11", note: "චතුරාර්ය සත්‍ය" }],
    practice: ["දිනකට මිනිත්තු 5ක් නිශ්ශබ්දව හුස්ම නිරීක්ෂණය කරන්න"],
  },
};

function mockAnswer() {
  return normalizeAnswer(MOCK_ANSWERS.default);
}
