// Snap & Diagnose – Cloudflare Worker.
// Routes: GET /  (app) · POST /api/diagnose · POST /api/event · GET /eval (test set runner) · GET /health · GET /models
import { SERVICES, SERVICE_IDS, byId } from "./services.js";
import { applySafety } from "./safety.js";
import { APP_HTML } from "./app.html.js";
import { EVAL_HTML } from "./eval.html.js";
import CASES from "./cases.js";

// Fastest first. Each model gets MODEL_TIMEOUT_MS before we move on to the next.
const MODEL_FALLBACKS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-flash-lite-latest", "gemini-flash-latest"];
const MODEL_TIMEOUT_MS = 20000;

const SYSTEM_PROMPT = `You are Snap & Diagnose, a home-repair triage assistant inside the Urban Company app in India.
A customer shows you a home problem as a photo and/or words (English, Hindi or Hinglish). Many customers cannot name the problem; they describe symptoms.

Your job:
1. Work out the most likely problem in plain, simple English (no jargon).
2. Choose exactly ONE service_id from the SERVICE LIST below. Never invent a service. If nothing fits, or you truly cannot tell, use "inspection_visit".
3. Set urgency: "emergency" (fire, smoke, gas), "urgent" (sparks, burning smell, shock, water near electrics, flooding), "soon" (broken but safe), "can_wait" (minor, cosmetic).
4. Give up to 3 short safety_steps if there is any risk. Never tell the customer to open, touch or test anything electrical or gas-related.
5. Confidence: "high", "medium" or "low". Be honest.
6. If confidence is low AND no answers have been given yet, ask ONE short follow_up_question with 2-3 options that would change your answer. The question must never require touching anything dangerous. Otherwise leave follow_up_question empty.
7. seen_in_photo: what you actually see in the photo (empty if no photo). from_words: key facts taken from the customer's words (room, how long, what happens). Never guess the room from a photo.
8. Write a short Fix Brief the professional will read: problem, what to tell the expert, and 1-2 questions to ask.

How to write (the customer reads this on a phone):
- likely_issue: max 7 words, plain words, starts lower-case, no "Likely". Example: "loose wiring inside the switch".
- explanation: max 2 short sentences, speak to the customer as "you"/"your", never "the customer". Say what is happening and why it matters.
- confidence_reason: max 5 words naming the evidence, e.g. "scorch marks + sparking" or "AC runs, no cold air".
- seen_in_photo and from_words: 1-3 word tags each, max 3 tags, always in English even if the customer wrote Hindi, e.g. "Kitchen", "Sparks", "No service in 2 years". Never copy their sentences.
- follow_up_question: max 10 words; options max 3 words each.
- Fix Brief fields: one sentence each, written for the professional.
Do not quote prices. Do not promise arrival times. Do not suggest DIY repairs.

SERVICE LIST (id: name — typical symptoms):
${SERVICES.map((s) => `- ${s.id}: ${s.name} — ${s.symptoms}`).join("\n")}`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    likely_issue: { type: "STRING" },
    explanation: { type: "STRING" },
    confidence: { type: "STRING", enum: ["high", "medium", "low"] },
    confidence_reason: { type: "STRING" },
    seen_in_photo: { type: "ARRAY", items: { type: "STRING" } },
    from_words: { type: "ARRAY", items: { type: "STRING" } },
    service_id: { type: "STRING" },
    urgency: { type: "STRING", enum: ["emergency", "urgent", "soon", "can_wait"] },
    safety_steps: { type: "ARRAY", items: { type: "STRING" } },
    follow_up_question: { type: "STRING" },
    follow_up_options: { type: "ARRAY", items: { type: "STRING" } },
    brief_problem: { type: "STRING" },
    brief_tell_expert: { type: "STRING" },
    brief_ask: { type: "STRING" },
  },
  required: ["likely_issue", "explanation", "confidence", "service_id", "urgency", "brief_problem", "brief_tell_expert", "brief_ask"],
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });
const html = (body) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });

async function callGemini(env, parts) {
  const models = [env.GEMINI_MODEL, ...MODEL_FALLBACKS].filter(Boolean);
  let lastErr = "no model tried", rateLimited = false;
  for (const model of models) {
    const generationConfig = { temperature: 0.2, responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA };
    // 2.5 models accept a thinking budget; 0 keeps replies fast. Newer models use their own defaults.
    if (model.startsWith("gemini-2.5")) generationConfig.thinkingConfig = { thinkingBudget: 0 };
    const t0 = Date.now();
    let res;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_KEY },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [{ role: "user", parts }],
            generationConfig,
          }),
          signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
        }
      );
    } catch (e) {
      lastErr = `${model}: ${e.name === "TimeoutError" ? "timed out" : e.message}`;
      console.log(JSON.stringify({ ev: "model_fail", model, ms: Date.now() - t0, why: lastErr }));
      continue;
    }
    if (!res.ok) {
      const t = await res.text();
      lastErr = `${model}: ${res.status} ${t.slice(0, 200)}`;
      if (res.status === 429) rateLimited = true;
      console.log(JSON.stringify({ ev: "model_fail", model, ms: Date.now() - t0, status: res.status }));
      // a bad key will fail on every model: stop early
      if (res.status === 400 && /API key/i.test(t)) break;
      continue;
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    try {
      return { model, ms: Date.now() - t0, parsed: JSON.parse(text) };
    } catch {
      lastErr = `${model}: reply was not valid JSON`;
    }
  }
  throw Object.assign(new Error("No model answered"), { detail: lastErr, status: rateLimited ? 429 : 502 });
}

async function diagnose(request, env) {
  if (!env.GEMINI_KEY) return json({ error: "The server has no GEMINI_KEY yet." }, 500);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Bad request" }, 400); }
  const text = String(body.text || "").slice(0, 1500);
  const chips = Array.isArray(body.chips) ? body.chips.slice(0, 6).map(String) : [];
  const answers = Array.isArray(body.answers) ? body.answers.slice(0, 2) : [];
  const image = typeof body.image === "string" && body.image.length < 2_500_000 ? body.image : null;
  if (!text && !chips.length && !image) return json({ error: "Add a few words, a chip or a photo first." }, 400);

  const userWords = [chips.length ? `Symptoms picked: ${chips.join(", ")}` : "", text ? `Customer's words: ${text}` : ""]
    .filter(Boolean).join("\n");
  const parts = [{ text: [userWords || "No words given.", image ? "A photo is attached." : "No photo.",
    answers.length ? `Answers to your question: ${answers.map((a) => `${a.q} -> ${a.a}`).join("; ")}. Do not ask another question.` : ""]
    .filter(Boolean).join("\n") }];
  if (image) parts.push({ inline_data: { mime_type: "image/jpeg", data: image.replace(/^data:image\/\w+;base64,/, "") } });

  const started = Date.now();
  let model, ai;
  try {
    ({ model, parsed: ai } = await callGemini(env, parts));
  } catch (e) {
    console.log(JSON.stringify({ event: "diagnose_error", message: e.message, detail: e.detail, status: e.status }));
    const busy = e.status === 429;
    return json({ error: busy ? "Too many requests right now. Try again in a minute." : "Couldn't diagnose that. Try again." , detail: String(e.detail || e.message).slice(0, 200) }, busy ? 429 : 502);
  }

  if (!SERVICE_IDS.has(ai.service_id)) ai.service_id = "inspection_visit";
  if (answers.length) { ai.follow_up_question = ""; ai.follow_up_options = []; }
  const safety = applySafety(`${userWords}\n${answers.map((a) => a.a).join(" ")}`, ai);
  const service = byId(ai.service_id);
  const result = {
    likely_issue: ai.likely_issue,
    explanation: ai.explanation,
    confidence: ai.confidence,
    confidence_reason: String(ai.confidence_reason || "").slice(0, 60),
    seen_in_photo: image ? (ai.seen_in_photo || []).slice(0, 4) : [],
    from_words: (ai.from_words || []).slice(0, 4),
    service: { id: service.id, name: service.name, pro: service.pro, group: service.group },
    urgency: safety.urgency,
    safety_steps: safety.safety_steps,
    safety_rules: safety.safety_rules,
    follow_up: ai.follow_up_question ? { question: ai.follow_up_question, options: (ai.follow_up_options || []).slice(0, 3) } : null,
    brief: { problem: ai.brief_problem, tell_expert: ai.brief_tell_expert, ask: ai.brief_ask },
    model,
    ms: Date.now() - started,
  };
  console.log(JSON.stringify({
    event: "diagnose", session: String(body.session || "").slice(0, 40), source: body.source === "eval" ? "eval" : "app",
    has_photo: Boolean(image), chips, words_len: text.length, answered: answers.length > 0,
    service: service.id, urgency: result.urgency, confidence: result.confidence, asked_follow_up: Boolean(result.follow_up),
    safety_rules: safety.safety_rules, model, ms: result.ms,
  }));
  return json(result);
}

async function event(request) {
  let body = {};
  try { body = await request.json(); } catch {}
  const allowed = ["open", "start", "feedback_up", "feedback_down", "book_click", "not_right", "follow_up_answered"];
  if (!allowed.includes(body.type)) return json({ ok: false }, 400);
  console.log(JSON.stringify({ event: body.type, session: String(body.session || "").slice(0, 40), service: String(body.service || "").slice(0, 40) }));
  return json({ ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname === "/" && request.method === "GET") return html(APP_HTML);
    if (pathname === "/api/diagnose" && request.method === "POST") return diagnose(request, env);
    if (pathname === "/api/event" && request.method === "POST") return event(request);
    if (pathname === "/eval") return html(EVAL_HTML);
    if (pathname === "/cases.json") return json(CASES);
    if (pathname === "/services.json") return json(SERVICES);
    if (pathname === "/health") return json({ ok: true, geminiKeySet: Boolean(env.GEMINI_KEY) });
    if (pathname === "/models") {
      if (!env.GEMINI_KEY) return json({ error: "no key" }, 500);
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", { headers: { "x-goog-api-key": env.GEMINI_KEY } });
      const d = await r.json();
      return json((d.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent")).map((m) => m.name));
    }
    return new Response("Not found", { status: 404 });
  },
};
