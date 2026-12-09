/**
 * GitHub Pages සඳහා ස්ථිතික (static) අනුවාදය නිපදවීම.
 *
 *   npm run build:pages
 *
 * මෙය public/ ගොනු dist/ වෙත පිටපත් කර:
 *   1. root-relative මාර්ග (/css, /js, /assets) relativity මාර්ග ලෙස වෙනස් කරයි
 *      (project page: https://user.github.io/repo/ හි ධාවනය වීමට)
 *   2. AI සේවායකට සම්බන්ධ නොවන නිසා නිදර්ශන (demo) අනුවාදයක් බව සලකුණු කරයි
 *
 * සැබෑ AI පිළිතුරු සඳහා Vercel deploy එක භාවිත කරන්න (README බලන්න).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "public");
const OUT = path.join(ROOT, "dist");

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true });

// .nojekyll — GitHub Pages විසින් _ මඟින් ආරම්භ වන ගොනු ඉවත් කිරීම වළක්වයි
fs.writeFileSync(path.join(OUT, ".nojekyll"), "");

const file = path.join(OUT, "index.html");
const html = fs.readFileSync(file, "utf8");
const demo = [
  "<head>",
  '  <meta name="pds-mode" content="demo" />',
  "  <!-- GitHub Pages: ස්ථිතික නිදර්ශන අනුවාදය -->",
].join("\n");
const rel = html
  .replace(/href="\/assets\//g, 'href="./assets/')
  .replace(/href="\/css\//g, 'href="./css/')
  .replace(/src="\/js\//g, 'src="./js/')
  .replace("<head>", demo);
if (rel.includes('="/css/') || rel.includes('="/js/') || rel.includes('="/assets/')) {
  console.error("✘ root-relative මාර්ග ඉතිරිව ඇත — build අසාර්ථකයි.");
  process.exit(1);
}
fs.writeFileSync(file, rel);
console.log("✔ GitHub Pages ස්ථිතික අනුවාදය dist/ වෙත නිපදවා ඇත.");
