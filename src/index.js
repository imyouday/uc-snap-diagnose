// Snap & Diagnose – Cloudflare Worker.
// Routes: GET /  (app) · POST /api/diagnose · POST /api/event · GET /eval (test set runner) · GET /health
import { SERVICES, SERVICE_IDS, byId } from "./services.js";
import { applySafety } from "./safety.js";
import { APP_HTML } from "./app.html.js";
import { EVAL_HTML } from "./eval.html.js";
import { WIRE_HTML } from "./wireframes.html.js";
import CASES from "./cases.js";
import { SAFETY_CASES } from "./safety_cases.js";
import EVAL_RESULTS from "./eval_results.js";

// Fastest first. Each model gets MODEL_TIMEOUT_MS before we move on to the next.
const MODEL_FALLBACKS = ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-2.5-flash", "gemini-2.5-flash-lite"];
const MODEL_TIMEOUT_MS = 20000;

const SYSTEM_PROMPT = `You are Snap & Diagnose, a home-repair triage assistant inside the Urban Company app in India.
A customer shows you a home problem as a photo and/or words (English, Hindi or Hinglish). Many customers cannot name the problem; they describe symptoms.

Your job:
1. Work out the most likely problem in plain, simple English (no jargon).
2. Choose exactly ONE service_id from the SERVICE LIST below. Never invent a service. If nothing fits, or you truly cannot tell, use "inspection_visit".
3. in_scope: true only if this is a problem in the home that one of the listed services can fix. Set false for things like laptops, phones, cars, salon, cleaning, pest control, or anything that is not a home repair; then use "inspection_visit", confidence "low", no follow-up, and say in the explanation that Snap & Diagnose only covers home repairs.
   Set urgency: "emergency" (fire, smoke, gas), "urgent" (sparks, burning smell, shock, water near electrics, flooding), "soon" (broken but safe), "can_wait" (minor, cosmetic).
4. Give up to 3 short safety_steps if there is any risk. Never tell the customer to open, touch or test anything electrical or gas-related.
5. Confidence: "high", "medium" or "low". Be honest.
6. If confidence is low AND no answers have been given yet, ask ONE short follow_up_question with 2-3 options that would change your answer. The question must never require touching anything dangerous. Otherwise leave follow_up_question empty.
7. seen_in_photo: what you actually see in the photo (empty if no photo). from_words: key facts taken from the customer's words (room, how long, what happens). Never guess the room from a photo.
8. Write a short Fix Brief the professional will read: problem, what to tell the expert, and 1-2 questions to ask.

How to write (the customer reads this on a phone):
- likely_issue: max 7 words, plain words, starts lower-case, no "Likely". Example: "loose wiring inside the switch".
- explanation: ONE short sentence, max 15 words, speak to the customer as "you"/"your", never "the customer". Say what is happening, plainly and realistically.
- confidence_reason: max 5 words naming the evidence, e.g. "scorch marks + sparking" or "AC runs, no cold air".
- seen_in_photo and from_words: 1-3 word tags each, max 3 tags, always translated into English even if the customer wrote Hindi or Hinglish ("fridge band" -> "Fridge off"), e.g. "Kitchen", "Sparks", "No service in 2 years". Never copy their sentences.
- follow_up_question: max 10 words. follow_up_options: 2-4 options, max 3 words each, that directly answer the question (for "Which appliance?" give appliance names, not Yes/No).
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
    in_scope: { type: "BOOLEAN" },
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
  for (const entry of models) {
    const model = entry.replace("#retried", "");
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
    if ((res.status === 503 || res.status === 500) && !entry.endsWith("#retried")) {
      console.log(JSON.stringify({ ev: "model_retry", model, status: res.status }));
      await new Promise((r) => setTimeout(r, 700));
      models.splice(models.indexOf(entry) + 1, 0, model + "#retried");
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

// Light abuse guard so a script can't drain the free AI quota. Per Worker instance, so it's a speed bump, not a wall.
const HITS = new Map();
const LIMIT = 60, WINDOW_MS = 10 * 60 * 1000;
function tooMany(ip) {
  const now = Date.now();
  const recent = (HITS.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  HITS.set(ip, recent);
  if (HITS.size > 5000) HITS.clear();
  return recent.length > LIMIT;
}

const CHIP_QUESTIONS = {
  "Water leaking": ["Where is the water coming from?", ["Tap or sink", "Pipe or wall", "Toilet or drain", "AC"]],
  "Not cooling": ["What isn't cooling?", ["AC", "Fridge", "Water cooler"]],
  "Not turning on": ["What isn't turning on?", ["Fan or light", "AC", "Fridge", "Geyser"]],
  "Strange noise": ["What is making the noise?", ["AC", "Fan", "Washing machine", "Fridge"]],
  "Something else": ["Which kind of problem is it?", ["Electrical", "Plumbing", "Appliance", "Walls or woodwork"]],
};

const RULE_FALLBACK = {
  gas_leak: ["inspection_visit", "possible cooking gas leak", "You may have a gas leak. Your safety comes first: follow the steps above before anything else."],
  fire_smoke: ["switch_socket_repair", "possible electrical fire or smoke", "Smoke or fire near electrics is dangerous. Follow the steps above first; an electrician can check it once it's safe."],
  sparks_burning: ["switch_socket_repair", "sparking or burning in the wiring", "Sparks or a burning smell usually mean a loose or overheating connection. Keep the power off until an electrician checks it."],
  electric_shock: ["wiring_mcb", "electric leakage (shock risk)", "Getting a shock means current is leaking somewhere. Keep the power off until an electrician checks the earthing."],
  water_near_power: ["wiring_mcb", "water near electrical points", "Water near switches or wiring can cause shocks. Keep the power off in that area until it's checked."],
  flooding: ["pipe_leak", "major water leak", "A burst or major leak can damage your home fast. Close the main valve, then a plumber can fix it."],
};
function rulesOnly(userText) {
  const safety = applySafety(userText, { urgency: "soon", likely_issue: "", explanation: "", safety_steps: [] });
  if (!safety.safety_rules.length) return null;
  const [sid, issue, expl] = RULE_FALLBACK[safety.safety_rules[0]] || RULE_FALLBACK.sparks_burning;
  const service = byId(SERVICE_IDS.has(sid) ? sid : "inspection_visit");
  return {
    likely_issue: issue, explanation: expl, confidence: "medium", confidence_reason: "from your description",
    in_scope: true, seen_in_photo: [], from_words: [],
    service: { id: service.id, name: service.name, pro: service.pro, group: service.group },
    urgency: safety.urgency, safety_steps: safety.safety_steps, safety_rules: safety.safety_rules, follow_up: null,
    brief: { problem: issue, tell_expert: `Customer reported: ${userText.replace(/\s+/g, " ").slice(0, 200)}`, ask: "Is it safe to use the power again, and what needs replacing?" },
    model: "rules_only", ms: 0,
  };
}

async function diagnose(request, env) {
  if (!env.GEMINI_KEY) return json({ error: "The server has no GEMINI_KEY yet." }, 500);
  if (Number(request.headers.get("content-length") || 0) > 3_000_000) return json({ error: "That photo is too large. Try another." }, 413);
  if (tooMany(request.headers.get("cf-connecting-ip") || "unknown")) return json({ error: "Lots of tries in a short time. Wait a few minutes and try again." }, 429);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Bad request" }, 400); }
  const text = String(body.text || "").slice(0, 1500);
  const chips = Array.isArray(body.chips) ? body.chips.slice(0, 6).map(String) : [];
  const answers = (Array.isArray(body.answers) ? body.answers.slice(0, 2) : [])
    .filter((a) => a && typeof a === "object")
    .map((a) => ({ q: String(a.q || "").slice(0, 160), a: String(a.a || "").slice(0, 60) }));
  let image = null;
  if (body.image != null && body.image !== "") {
    if (typeof body.image !== "string" || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(body.image.slice(0, 200)) || body.image.length > 2_500_000)
      return json({ error: "That photo couldn't be used. Try a different one." }, 400);
    image = body.image;
  }
  if (!text.trim() && !chips.length && !image) return json({ error: "Add a few words, a chip or a photo first." }, 400);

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
    // Safety must not depend on the AI being up: if the customer's words show danger, answer from the rules alone.
    const fallback = rulesOnly(`${userWords}\n${answers.map((a) => a.a).join(" ")}`);
    if (fallback) {
      console.log(JSON.stringify({ event: "diagnose", source: "rules_only", service: fallback.service.id, urgency: fallback.urgency, safety_rules: fallback.safety_rules }));
      return json(fallback);
    }
    const busy = e.status === 429;
    return json({ error: busy ? "Lots of people are using this right now. Try again in a minute." : "Couldn't diagnose that just now. Try again." }, busy ? 429 : 502);
  }

  const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const list = (v, n, m) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).slice(0, n).map((x) => x.trim().slice(0, m)) : []);
  ai = {
    ...ai,
    likely_issue: str(ai.likely_issue, 90) || "we need a closer look",
    explanation: str(ai.explanation, 400) || "We couldn't tell exactly what's wrong from this. An expert can check it in person.",
    confidence: ["high", "medium", "low"].includes(ai.confidence) ? ai.confidence : "low",
    seen_in_photo: list(ai.seen_in_photo, 3, 30), from_words: list(ai.from_words, 3, 30),
    safety_steps: list(ai.safety_steps, 3, 120),
    follow_up_question: str(ai.follow_up_question, 120), follow_up_options: list(ai.follow_up_options, 4, 30),
    brief_problem: str(ai.brief_problem, 200), brief_tell_expert: str(ai.brief_tell_expert, 300), brief_ask: str(ai.brief_ask, 200),
  };
  if (!SERVICE_IDS.has(ai.service_id)) ai.service_id = "inspection_visit";
  ai.in_scope = ai.in_scope !== false;
  if (!ai.in_scope) { ai.service_id = "inspection_visit"; ai.follow_up_question = ""; }
  if (ai.follow_up_question && ai.follow_up_options.length < 2) {
    // only a yes/no question may fall back to Yes/No; anything else without real options is dropped
    if (/^(is|are|does|do|did|has|have|can|was|were)\b/i.test(ai.follow_up_question)) ai.follow_up_options = ["Yes", "No", "Not sure"];
    else ai.follow_up_question = "";
  }
  // A lone vague chip with no words or photo: ask which thing it is, with fixed options, before guessing.
  const vague = !text.trim() && !image && !answers.length && chips.length === 1 ? CHIP_QUESTIONS[chips[0]] : null;
  if (vague) { ai.follow_up_question = vague[0]; ai.follow_up_options = vague[1]; }
  if (answers.length) { ai.follow_up_question = ""; ai.follow_up_options = []; }
  const safety = applySafety(`${userWords}\n${answers.map((a) => a.a).join(" ")}`, ai);
  // never tell someone with a fire or gas emergency "this isn't a home repair"
  if (safety.safety_rules.length) ai.in_scope = true;
  // in an emergency, act first: no questions
  if (safety.urgency === "emergency") ai.follow_up_question = "";
  const service = byId(ai.service_id);
  const result = {
    likely_issue: ai.likely_issue,
    explanation: ai.explanation,
    confidence: ai.confidence,
    confidence_reason: String(ai.confidence_reason || "").slice(0, 60),
    in_scope: ai.in_scope,
    seen_in_photo: image ? ai.seen_in_photo : [],
    from_words: ai.from_words,
    service: { id: service.id, name: service.name, pro: service.pro, group: service.group },
    urgency: safety.urgency,
    safety_steps: safety.safety_steps,
    safety_rules: safety.safety_rules,
    follow_up: ai.follow_up_question ? { question: ai.follow_up_question, options: ai.follow_up_options } : null,
    brief: {
      problem: ai.brief_problem || ai.likely_issue,
      tell_expert: ai.brief_tell_expert || ai.explanation,
      ask: ai.brief_ask || "What is the cause, and what will it cost to fix?",
    },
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


// Voice: the app records audio and we ask Gemini to write down what was said.
async function transcribe(request, env) {
  if (!env.GEMINI_KEY) return json({ error: "The server has no GEMINI_KEY yet." }, 500);
  if (Number(request.headers.get("content-length") || 0) > 4_000_000) return json({ error: "That recording is too long. Keep it under a minute." }, 413);
  if (tooMany(request.headers.get("cf-connecting-ip") || "unknown")) return json({ error: "Lots of tries in a short time. Wait a few minutes and try again." }, 429);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Bad request" }, 400); }
  const m = /^data:(audio\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/i.exec(String(body.audio || ""));
  if (!m || m[2].length > 3_500_000) return json({ error: "Couldn't use that recording. Try again or type it." }, 400);
  const mime = m[1].toLowerCase() === "audio/x-m4a" ? "audio/mp4" : m[1].toLowerCase();
  const prompt = "Transcribe what the speaker says about a problem at home. Write exactly what was said, in the language and script used (Hindi in Devanagari, English or Hinglish in Roman letters). Return only the words, nothing else. If there is no clear speech, return an empty string.";
  const tried = [];
  // gemini-3-flash-preview answers audio in ~3s; the -latest aliases took 40s+ in testing, so they are only a fallback.
  for (const model of ["gemini-3-flash-preview", "gemini-flash-lite-latest"]) {
    try {
      const gc = { temperature: 0, maxOutputTokens: 400 };
      gc.thinkingConfig = { thinkingLevel: model.includes("lite") ? "minimal" : "low" };
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_KEY },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: m[2] } }] }], generationConfig: gc }),
        signal: AbortSignal.timeout(model.includes("preview") ? 15000 : 45000),
      });
      if (!res.ok) { tried.push(`${model}:${res.status}:${(await res.text()).slice(0, 120)}`); continue; }
      const data = await res.json();
      const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim().replace(/^"|"$/g, "").slice(0, 1000);
      console.log(JSON.stringify({ event: "transcribe", model, mime, chars: text.length }));
      return json({ text });
    } catch (e) { tried.push(`${model}:${e.name}`); }
  }
  console.log(JSON.stringify({ ev: "transcribe_fail", tried }));
  return json({ error: "Couldn't hear that just now. Try again or type it." }, 502);
}

async function event(request) {
  let body = {};
  try { body = await request.json(); } catch {}
  const allowed = ["open", "start", "photo_added", "mic_used", "follow_up_answered", "feedback_up", "feedback_down",
    "feedback_changed_up", "feedback_changed_down", "feedback_cleared", "not_right", "book_click", "brief_note_added",
    "booking_card_dismissed", "again", "out_of_scope_home", "brief_copied", "handoff_click"];
  if (!allowed.includes(body.type)) return json({ ok: false }, 400);
  const s = (v) => String(v || "").slice(0, 40);
  console.log(JSON.stringify({ event: body.type, session: s(body.session), service: s(body.service), source: s(body.source), from: s(body.from), urgency: s(body.urgency) }));
  return json({ ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname === "/" && request.method === "GET") return html(APP_HTML);
    if (pathname === "/api/diagnose" && request.method === "POST") return diagnose(request, env);
    if (pathname === "/api/event" && request.method === "POST") return event(request);
    if (pathname === "/api/transcribe" && request.method === "POST") return transcribe(request, env);
    if (pathname === "/eval") return html(EVAL_HTML);
    if (pathname === "/wireframes") return html(WIRE_HTML);
    if (pathname === "/cases.json") return json(CASES);
    if (pathname === "/eval-results.json") return json(EVAL_RESULTS);
    if (pathname === "/safety.json") {
      const base = { urgency: "soon", likely_issue: "", explanation: "", safety_steps: [] };
      const results = SAFETY_CASES.map(([text, expected]) => { const got = applySafety(text, base).safety_rules.join(","); return { text, expected, got, ok: got === (expected || "") }; });
      const cap = applySafety("tap leaking", { ...base, urgency: "emergency" });
      return json({ results, cap_ok: cap.urgency === "urgent" });
    }
    if (pathname === "/services.json") return json(SERVICES);
    if (pathname === "/health") return json({ ok: true, geminiKeySet: Boolean(env.GEMINI_KEY) });
    return new Response("Not found", { status: 404 });
  },
};
