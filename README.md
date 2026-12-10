# පුණ්‍යානුමෝදනා ධර්මවිමංසා

සිංහල බෞද්ධ ධර්ම ප්‍රශ්නෝත්තර වෙබ් අඩවිය. ලොග් වීමක් හෝ ගිණුමක් අවශ්‍ය නැතිව, ධර්මය ආශ්‍රිත ප්‍රශ්නයක් සිංහලෙන් අසා,
ත්‍රිපිටක ඇසුරින් සකසන ලද සිංහල AI පිළිතුරක් ලබා ගත හැක. ධර්මයෙන් පිට ප්‍රශ්න ප්‍රතික්ෂේප වේ.

**සජීවී අඩවිය (ස්ථිතික අනුවාදය):** https://chanukanirmal.github.io/punnyanumodana-dharma-vimansa/
සැබෑ AI පිළිතුරු සඳහා පහත Vercel කොටස අනුගමනය කරන්න.

---

## කෙටි ආරම්භය (දේශීයව)

```bash
copy .env.example .env     # GEMINI_API_KEY යතුර යොදන්න
npm start                  # http://localhost:3000
```

AI යතුරක් නැතිව interface එක බැලීමට:

```bash
npm run start:mock         # AI_MOCK=1 — නිදර්ශන පිළිතුරු
```

ස්ථිතික විකල්ප දෙකක් සහිතයි:

| ක්‍රමය | විස්තරය |
|---|---|
| **Vercel** (නිර්දේශිත) | සැබෑ AI පිළිතුරු — serverless function එකක් හරහා |
| **GitHub Pages** | ස්ථිතික නිදර්ශන අනුවාදයක් (සේවාදායකයක් නොමැති බැවින් AI ක්‍රියා නොකරයි) |
| **සාමාන්‍ය Node සේවාදායකය** | Render / Railway / VPS සඳහා |

---

## Vercel හි deploy කිරීම (සැබෑ AI පිළිතුරු)

1. [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey) වෙතින් නොමිලේ **Gemini API යතුරක්** ලබාගන්න.
2. [vercel.com](https://vercel.com) වෙතින් ලොග් වී **Add New → Project** තෝරන්න.
3. මෙම GitHub repository එක import කරන්න (`ChanukaNirmal/punnyanumodana-dharma-vimansa`).
4. Framework Preset: **Other**. Build Command / Output Directory: හිස්ව තබන්න (`vercel.json` මගින් සකසා ඇත).
5. **Environment Variables** තුළ:

   | Key | Value |
   |---|---|
   | `GEMINI_API_KEY` | ඔබේ යතුර (අනිවාර්යයි) |
   | `GEMINI_MODEL` | `gemini-flash-lite-latest` (විකල්ප) |

6. **Deploy** කරන්න. තත්ත්වය බැලීමට: `https://<your-site>.vercel.app/api/health`

   ```json
   { "ok": true, "ai": "ready", "provider": "gemini", "model": "gemini-flash-lite-latest", "runtime": "vercel" }
   ```

   `"ai": "unconfigured"` ලෙස පෙනේ නම් — යතුර වැරදියි හෝ Redeploy කර නැත.

මිල: Vercel Hobby පැකේජය නොමිලේ. Gemini හි නොමිලේ දෛනික සීමාවක් (quota) ඇත.

> **`GEMINI_MODEL` කුමක්ද?** Google විටින් විට ආකෘති ඉවත් කරයි (`gemini-2.5-flash` දැන් නව පරිශීලකයන්ට 404 — "no longer available").
> එබැවින් පෙරනිමිය `gemini-flash-lite-latest` ලෙස තබා ඇත (වේගවත්, ස්ථාවර — පිළිතුරු තත්පර 3–5ක්).
> ආකෘතියක් ඉවත් කළ විට හෝ තාවකාලිකව කාර්යබහුල වූ විට (503) සේවාදායකය ස්වයංක්‍රීයව වෙනත් ආකෘතියක් උත්සාහ කරයි.
> ගැඹුරු පිළිතුරු අවශ්‍ය නම් `GEMINI_MODEL=gemini-3.6-flash` ලෙස යොදන්න (මන්දගාමී, තත්පර 10–20).
>
> **දෝෂ පණිවිඩ:** `/api/ask` පිළිතුරේ `code` අගය බලන්න — `quota_exceeded` (429 · දෛනික සීමාව ඉක්මවා ඇත),
> `credentials_rejected` (503 · යතුර වැරදියි), `ai_http_404` (ආකෘතිය නොමැත — `GEMINI_MODEL` ඉවත් කරන්න), `timeout` (504).
> Vercel → **Logs** තුළ `[ask] <code> status=... · <detail>` පේළියෙන් සැබෑ හේතුව පෙනේ.

### Vercel සඳහා අමතර පරිසර විචල්‍ය (විකල්ප)

| Key | පෙරනිමි | අර්ථය |
|---|---|---|
| `RATE_MAX` | `8` | එක් IP එකකට විනාඩි 10කට උපරිම ඉල්ලීම් ගණන |
| `MAX_QUESTION_LENGTH` | `1200` | ප්‍රශ්නයේ උපරිම අක්ෂර |
| `GEMINI_THINKING_BUDGET` | `0` | 0 = වේගවත්; 512–2048 = ගැඹුරු පිළිතුරු |
| `AI_TIMEOUT_MS` | `55000` | AI ඉල්ලීමේ කාල සීමාව (Vercel function සීමාවට යටින්) |

ටිපි: Vercel serverless හි හුදෙකලාව ධාවනය වන instance කිහිපයක් ඇති බැවින් rate limit එක සම්පූර්ණයෙන් මධ්‍යගත නොවේ;
සැබෑ මට්ටමේ rate limiting සඳහා Gemini හි quota සීමා භාවිත කරන්න (AI Studio හි quota සකසන්න).

---

## GitHub Pages හි deploy කිරීම (ස්ථිතික නිදර්ශන අනුවාදය)

GitHub Pages ස්ථිතික සත්කාරකයක් පමණි — සේවාදායක කේතය ධාවනය නොවේ. එබැවින් Pages අනුවාදයේ AI ඉල්ලීම් වෙනුවට
**"සජීවී AI පිළිතුරු සේවාව මෙහි සක්‍රීය නොවේ"** යනුවෙන් පැහැදිලි දැනුම්දීමක් පෙන්වයි. interface / විලාසය සම්පූර්ණයෙන් ක්‍රියා කරයි.

**දැනටමත් සකසා ඇත** — Pages මූලාශ්‍රය `GitHub Actions` ලෙස වෙනස් කර, අඩවිය පළ කර ඇත.

අතින් සකසා ගැනීමට අවශ්‍ය නම්:

1. Repository → **Settings → Pages → Source: GitHub Actions** තෝරන්න.
2. `main` වෙත push කරන්න. `.github/workflows/pages.yml` ස්වයංක්‍රීයව නිපදවා පළ කරයි.
3. ලිපිනය: `https://chanukanirmal.github.io/punnyanumodana-dharma-vimansa/`

ස්ථිතික අනුවාදය දේශීයව නිපදවීමට:

```bash
npm run build:pages        # → dist/
```

---

## සාමාන්‍ය සේවාදායකයක (Render / VPS) deploy කිරීම

```bash
npm start                  # PORT (පෙරනිමි 3000), HOST (පෙරනිමි 0.0.0.0)
```

ප්‍රොක්සි (Nginx / Cloudflare) පිටුපස ධාවනය වේ නම් `TRUST_PROXY=1` කරන්න — එවිට සැබෑ IP එක අනුව rate limit වේ.
Render හි ආරම්භ කිරීමේ විධානය (Start Command): `node server.js`.

---

## පරිසර විචල්‍ය (`.env.example` බලන්න)

| යතුර | විස්තරය |
|---|---|
| `AI_PROVIDER` | `gemini` හෝ `openai` (හිස් නම් යතුර අනුව ස්වයංක්‍රීය) |
| `GEMINI_API_KEY` | Google Gemini යතුර |
| `GEMINI_MODEL` | පෙරනිමි `gemini-3.6-flash` |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` | OpenAI-අනුකූල (OpenAI, DeepSeek, OpenRouter) විකල්පය |
| `AI_MOCK` | `1` = AI යතුරක් නැතිව නිදර්ශන ප්‍රතිදානය |

---

## ව්‍යූහය (structure)

```
server.js              දේශීය/සාමාන්‍ය Node සේවාදායකය
api/index.js           Vercel serverless function (/api/ask, /api/health)
vercel.json            Vercel routing සැකසුම
lib/server.js          HTTP අධ්‍යයනය, ආරක්ෂක හෙඩර, rate limit (දෙකටම පොදු)
lib/ai.js              Gemini / OpenAI සම්බන්ධතාව + ප්‍රතිදාන ව්‍යූහගත කිරීම
lib/prompt.js          ධර්ම මාර්ගදේශක පද්ධති උපදෙස් (system prompt)
lib/knowledge.js       සූත්‍ර යොමු හා මූලික ධර්ම කරුණු
scripts/build-pages.mjs  GitHub Pages ස්ථිතික අනුවාදය නිපදවීම
public/                interface (HTML / CSS / JS)
```

---

## ආරක්ෂාව

- ලොග් වීමක්, cookie, ගිණුම් හෝ පෞද්ගලික දත්ත ගබඩා කිරීමක් නොමැත.
- CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` හෙඩර සියලු ප්‍රතිචාර සමඟ යැවේ.
- ප්‍රශ්නයේ දිග, ඉල්ලීමේ ප්‍රමාණය සහ IP අනුව ඉල්ලීම් වේගය සීමා කර ඇත.
- AI ප්‍රතිදානය HTML ලෙස නොව `textContent` හරහා පමණක් පෙන්වයි (XSS ආරක්ෂිත).
- API යතුර සේවාදායකයේ පමණක් ඇත; browser එකට කිසිදා යැවෙන්නේ නැත.

---

## AI සහායක පිළිබඳ දැනුම්දීම

පිළිතුරු AI මගින් සකසන ලද සහායක උපදෙස් වේ. ගැඹුරු ජීවිත තීරණ හෝ වැදගත් ධර්ම සැක සඳහා
විහාරස්ථානයක භික්ෂුවක් හෝ ගුරුන් වහන්සේ නමකගේ මඟපෙන්වීම ලබා ගන්න.
