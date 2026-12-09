/**
 * නිදර්ශන ප්‍රකාරයේ (demo) සේවාදායකය — AI යතුරක් නැතිව interface එක පරීක්ෂා කිරීමට.
 *   npm run start:mock   →  http://localhost:3000
 */
process.env.AI_MOCK = "1";
await import("../server.js");
