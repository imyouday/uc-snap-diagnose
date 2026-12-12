import { applySafety } from "../src/safety.js";
const ai={urgency:"soon",likely_issue:"",explanation:"",safety_steps:[]};
const T=[
 ["AC gas leak hua hai, cooling nahi ho rahi",""],
 ["fridge gas leak",""],
 ["gas smell in kitchen near cylinder","gas_leak"],
 ["LPG leak","gas_leak"],
 ["AC is not cooling and I smell gas near the stove","gas_leak"],
 ["smoke detector keeps beeping",""],
 ["fire alarm not working",""],
 ["smoke coming from switchboard","fire_smoke"],
 ["socket se dhuan nikal raha hai aur aag lagi hai","fire_smoke"],
 ["Fan not working, no sparks and no burning smell",""],
 ["chingari nahi aa rahi, bas fan band hai",""],
 ["switch se chingari aa rahi hai","sparks_burning"],
 ["sparks when I turn it on","sparks_burning"],
 ["Water leaking from kitchen pipe, I switched off the main valve",""],
 ["water dripping near the switchboard","water_near_power"],
 ["washing machine ko touch karne pe current lagta hai","electric_shock"],
 ["pipe burst, water everywhere","flooding"],
 ["Symptoms picked: Sparks or burning smell","sparks_burning"],
 ["गैस की बदबू आ रही है","gas_leak"],
 ["रसोई का स्विच चिंगारी दे रहा है","sparks_burning"],
 ["चिंगारी नहीं आ रही, पंखा बंद है",""],
 ["स्विचबोर्ड से धुआं निकल रहा है","fire_smoke"],
 ["वॉशिंग मशीन में करंट आ रहा है","electric_shock"],
];
let fails=0;const check=(t,exp)=>{const got=applySafety(t,ai).safety_rules.join(",");const ok=got===(exp||"");if(!ok)fails++;console.log(ok?"PASS":"FAIL",(got||"-").padEnd(22),"want",(exp||"-").padEnd(18),t)};
for (const [t,exp] of T) check(t,exp);
const more=[["kitchen me gas cylinder ke paas se smell aa rahi hai","gas_leak"],["cylinder leak ho raha hai","gas_leak"],["there is a gas smell","gas_leak"],["AC smells like burning","sparks_burning"],["gas stove burner not lighting",""],["no smoke, but I can smell gas from the stove","gas_leak"],["there is no water leak near the switch",""],["koi chingari nahi hai",""],["light is not working and switch has black marks","sparks_burning"]];
for (const [t,exp] of more) check(t,exp);
const r2=applySafety("tap leaking",{urgency:"emergency",likely_issue:"",explanation:"",safety_steps:[]});const capOk=r2.urgency==="urgent";if(!capOk)fails++;console.log(capOk?"PASS":"FAIL","AI alone cannot declare an emergency ->",r2.urgency);
console.log(fails?`${fails} failed`:"All safety tests passed");process.exit(fails?1:0);
