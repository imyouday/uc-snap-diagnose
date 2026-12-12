import { applySafety } from "../src/safety.js";
import { SAFETY_CASES } from "../src/safety_cases.js";
const ai={urgency:"soon",likely_issue:"",explanation:"",safety_steps:[]};
let fails=0;const check=(t,exp)=>{const got=applySafety(t,ai).safety_rules.join(",");const ok=got===(exp||"");if(!ok)fails++;console.log(ok?"PASS":"FAIL",(got||"-").padEnd(22),"want",(exp||"-").padEnd(18),t)};
for (const [t,exp] of SAFETY_CASES) check(t,exp);
const r2=applySafety("tap leaking",{urgency:"emergency",likely_issue:"",explanation:"",safety_steps:[]});const capOk=r2.urgency==="urgent";if(!capOk)fails++;console.log(capOk?"PASS":"FAIL","AI alone cannot declare an emergency ->",r2.urgency);
console.log(fails?`${fails} failed`:"All safety tests passed");process.exit(fails?1:0);
