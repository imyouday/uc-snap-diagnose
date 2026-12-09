// Hard safety rules. They run on the user's words AND the AI's answer, and they always win over the AI.
const RANK = { can_wait: 0, soon: 1, urgent: 2, emergency: 3 };

export const RULES = [
  {
    id: "fire_smoke", level: "emergency",
    match: /\b(fire(?! (hazard|risk))|flames?|aag|smoke|smoking|dhua|dhuan)\b/i,
    steps: ["Leave the room and keep others out", "If it's safe, switch off the main power", "Call 101 (fire) if there's fire or heavy smoke"],
  },
  {
    id: "gas_leak", level: "emergency",
    match: /\b(gas (leak|smell)|lpg|gas ki (smell|badbu)|cylinder leak|smell of gas)\b/i,
    steps: ["Don't switch any light or appliance on or off", "Turn off the cylinder regulator and open windows", "Leave and call the gas emergency number 1906"],
  },
  {
    id: "sparks_burning", level: "urgent",
    match: /(spark|sparking|chingari|burning smell|burnt smell|jalne ki|jal gaya|jal raha|melt|melting|short circuit|shot circuit|black marks?|scorch)/i,
    steps: ["Switch off the MCB for that room", "Don't touch the switch, socket or wire", "Keep children away from it"],
  },
  {
    id: "electric_shock", level: "urgent",
    match: /(shock|current lag|current aa raha|karant|earthing)/i,
    steps: ["Switch off the MCB before touching anything", "Don't touch the appliance or tap with wet hands", "Keep everyone away until it's checked"],
  },
  {
    id: "water_near_power", level: "urgent",
    match: /((water|paani|leak|seepage|dripping).{0,40}(switch|socket|board|mcb|wire|wiring|plug))|((switch|socket|board|mcb|wire|wiring|plug).{0,40}(water|paani|leak|seepage|wet))/i,
    steps: ["Switch off the power to that area at the MCB", "Don't touch wet switches or sockets", "Mop the water only after the power is off"],
  },
  {
    id: "flooding", level: "urgent",
    match: /(burst|flood|flooding|water everywhere|pipe phat|gushing)/i,
    steps: ["Close the main water valve", "Switch off power near the water", "Move valuables off the floor"],
  },
];

export function applySafety(userText, ai) {
  const aiText = [ai.likely_issue, ai.explanation, ...(ai.seen_in_photo || [])].join(" \n ");
  // Emergency rules (fire, gas) fire only on what the customer said, so the AI writing "fire hazard"
  // can't tell someone to call 101. Urgent rules also scan the AI's text and what it saw in the photo.
  const hits = RULES.filter((r) => r.match.test(userText) || (r.level !== "emergency" && r.match.test(aiText)));
  let urgency = RANK[ai.urgency] !== undefined ? ai.urgency : "soon";
  let steps = Array.isArray(ai.safety_steps) ? ai.safety_steps.slice(0, 3) : [];
  for (const r of hits) {
    if (RANK[r.level] > RANK[urgency]) urgency = r.level;
  }
  if (hits.length) {
    // Rule steps replace the AI's, most severe rule first.
    hits.sort((a, b) => RANK[b.level] - RANK[a.level]);
    steps = hits[0].steps;
  }
  return { urgency, safety_steps: steps, safety_rules: hits.map((r) => r.id) };
}
