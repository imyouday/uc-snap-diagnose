# Snap & Diagnose (Urban Company concept MVP)

A NextLeap PM Fellowship graduation project. A first-time Urban Company repair customer often can't name their next problem ("switch se chingari aa rahi hai"), so the job goes to the nearest handyman. Snap & Diagnose turns a photo and a few words into: what it likely is, how urgent it is, safety steps, and which UC service fixes it, plus a Fix Brief for the professional.

**This is a concept demo. It is not affiliated with Urban Company and makes no real bookings.**

## How it works
1. The customer picks symptom chips, types or speaks in Hindi or English, and optionally adds a photo.
2. A Cloudflare Worker sends it to Google Gemini with a fixed list of UC repair services (`src/services.js`). The AI must pick from that list or fall back to an inspection visit.
3. Hard safety rules (`src/safety.js`) run on the customer's words and the AI's answer and always win: sparks, burning, gas, shock, water near power, flooding, fire.
4. If the AI isn't confident, it asks one follow-up question that never needs touching anything.
5. Each diagnosis is logged (no photos or text stored) to Cloudflare Workers Logs for the success metrics.

## Pages
- `/` the app · `/eval` runs the labelled test set (`src/cases.js`) against the live AI and scores it · `/health` setup check

## Run your own
- Edit `web/*.html`, then `node build.mjs` to regenerate `src/*.html.js`.
- Cloudflare Worker secret `GEMINI_KEY` (free key from aistudio.google.com). Optional variable `GEMINI_MODEL`.
- Deployed by Cloudflare Workers Builds on every push to `main`.
