/**
 * පුණ්‍යානුමෝදනා ධර්මවිමංසා — සේවාදායකය
 * Node.js විකල්ප දෙකක් (dependencies) නොමැතිව ධාවනය වේ.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { askDharma } from "./lib/ai.js";
import { createApp } from "./lib/server.js";

loadDotEnv(path.join(import.meta.dirname, ".env"));

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";

const app = createApp({ askDharma });
const server = http.createServer(app);

server.listen(PORT, HOST, () => {
  const ai = process.env.AI_MOCK === "1" ? "නිදර්ශන (mock)" : process.env.GEMINI_API_KEY ? "Gemini" : process.env.OPENAI_API_KEY ? "OpenAI-අනුකූල" : "සකසා නැත";
  console.log("");
  console.log("  ✦ පුණ්‍යානුමෝදනා ධර්මවිමංසා");
  console.log("  ➜ http://localhost:" + PORT);
  console.log("  AI සේවාව: " + ai);
  if (ai === "සකසා නැත") console.log("  ⚠ .env ගොනුවේ GEMINI_API_KEY හෝ OPENAI_API_KEY යතුරක් සකසන්න (.env.example බලන්න).");
  console.log("");
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

/** සරල .env ගොනු කියවන්නා (දැනටමත් පවතින පරිසර විචල්‍ය නොවෙනස් කරයි) */
function loadDotEnv(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}
