// Hard safety rules. They run on the customer's words (and, for non-emergency rules, the AI's answer),
// and they always win over the AI.
const RANK = { can_wait: 0, soon: 1, urgent: 2, emergency: 3 };

export const RULES = [
  {
    id: "fire_smoke", level: "emergency",
    match: /\b(fire|flames?|aag|smoke|smoking|dhua|dhuan)\b|आग|धुआ/i,
    // alarms, detectors, "fire hazard" talk and fireplaces are not a fire
    excuse: /\b(smoke|fire) (detector|alarm|sensor)s?\b|\bfire (hazard|risk|extinguisher|safety)\b|\bfire ?place\b/gi,
    steps: ["Leave the room and keep others out", "If it's safe, switch off the main power", "Call 101 (fire) if there's fire or heavy smoke"],
  },
  {
    id: "gas_leak", level: "emergency",
    match: /\b(lpg|gas\b.{0,30}\b(leak|leakage|smell|smells|badbu|boo|bu)|(smell|smells|badbu|boo)\b.{0,30}\bgas|cylinder\b.{0,30}\b(leak|leakage|smell|badbu|boo)|(smell|badbu)\b.{0,30}\bcylinder)\b|(गैस|सिलेंडर).{0,20}(बदबू|गंध|लीक|महक)|(बदबू|गंध|महक).{0,20}(गैस|सिलेंडर)/i,
    // AC / fridge refrigerant "gas" is not cooking gas, unless cooking gas is also mentioned
    onlyIf: (t) => /\b(lpg|cylinder|stove|chulha|burner|cooking gas|png|pipeline)\b/i.test(t)
      || !/\b(ac|a\.c\.?|air ?conditioner|fridge|refrigerator|refrigerant|cooling|thanda)\b/i.test(t),
    steps: ["Don't switch any light or appliance on or off", "Turn off the cylinder regulator and open windows", "Leave and call the gas emergency number 1906"],
  },
  {
    id: "sparks_burning", level: "urgent",
    // "light jal rahi hai" means a light is on, not something burning
    excuse: /\b(lights?|bulbs?|batti|indicators?|led|lamps?|diya|tube ?lights?)\b[^.!?\n]{0,20}?\bjal(ti|ta|te)?\s*(raha|rahi|rahe|gaya|gayi|hai|ni|nahi)?\b|(बत्ती|लाइट|बल्ब)[^।.!?\n]{0,15}जल/gi,
    match: /(spark|sparking|chingari|burning smell|burnt smell|smells? (of |like )?(burn|burnt|burning)|plastic smell|jalne ki|jal gaya|jal raha|melt|melting|short circuit|shot circuit|black marks?|scorch|चिंगारी|जल रह|जलने|जल गय)/i,
    steps: ["Switch off the MCB for that room", "Don't touch the switch, socket or wire", "Keep children away from it"],
  },
  {
    id: "electric_shock", level: "urgent",
    match: /(shock|current lag|current aa raha|karant|earthing|करंट|झटका)/i,
    steps: ["Switch off the MCB before touching anything", "Don't touch the appliance or tap with wet hands", "Keep everyone away until it's checked"],
  },
  {
    id: "water_near_power", level: "urgent",
    match: /((water|paani|leak|seepage|dripping).{0,40}\b(switch(board)?|socket|board|mcb|wires?|wiring|plug)\b(?! off))|(\b(switch(board)?|socket|board|mcb|wires?|wiring|plug)\b.{0,40}(water|paani|leak|seepage|wet))/i,
    steps: ["Switch off the power to that area at the MCB", "Don't touch wet switches or sockets", "Mop the water only after the power is off"],
  },
  {
    id: "flooding", level: "urgent",
    match: /(burst|flood|flooding|water everywhere|pipe phat|gushing|पाइप फट|बाढ़)/i,
    steps: ["Close the main water valve", "Switch off power near the water", "Move valuables off the floor"],
  },
];

// "no sparks", "without any smell", "chingari nahi" don't count
const NEG_BEFORE = /\b(no|not|never|without|nor|bina)\b(?:(?!\b(and|but|aur|par|lekin|so)\b)[^.!?,\n]){0,18}$/i;
const NEG_AFTER = /^[^.!?,\n]{0,14}(\b(nahi|nahin|nhi|not)\b|नहीं|नही)/i;

function hits(rule, raw) {
  if (!raw) return false;
  if (rule.onlyIf && !rule.onlyIf(raw)) return false;
  const text = rule.excuse ? raw.replace(rule.excuse, " ") : raw;
  const re = new RegExp(rule.match.source, "gi");
  let m;
  while ((m = re.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 30), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 20);
    if (!NEG_BEFORE.test(before) && !NEG_AFTER.test(after)) return true;
    if (m[0].length === 0) re.lastIndex++;
  }
  return false;
}

export function applySafety(userText, ai) {
  const aiText = [ai.likely_issue, ai.explanation, ...(ai.seen_in_photo || [])].join(" \n ");
  // Emergency rules (fire, gas) fire only on what the customer said, so the AI writing "fire hazard"
  // can't tell someone to call 101. Urgent rules also scan the AI's text and what it saw in the photo.
  const found = RULES.filter((r) => hits(r, userText) || (r.level !== "emergency" && hits(r, aiText)));
  let urgency = RANK[ai.urgency] !== undefined ? ai.urgency : "soon";
  let steps = Array.isArray(ai.safety_steps) ? ai.safety_steps.slice(0, 3) : [];
  // The AI alone may not declare an emergency: that takes a rule hit on the customer's words.
  if (urgency === "emergency" && !found.some((r) => r.level === "emergency")) urgency = "urgent";
  for (const r of found) {
    if (RANK[r.level] > RANK[urgency]) urgency = r.level;
  }
  if (found.length) {
    // Rule steps replace the AI's, most severe rule first.
    found.sort((a, b) => RANK[b.level] - RANK[a.level]);
    steps = found[0].steps;
  }
  return { urgency, safety_steps: steps, safety_rules: found.map((r) => r.id) };
}
