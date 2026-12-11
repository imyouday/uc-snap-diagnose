// Turns web/*.html into importable JS modules for the Worker. Run: node build.mjs
import { readFileSync, writeFileSync } from "node:fs";
for (const [src, out, name] of [["web/app.html", "src/app.html.js", "APP_HTML"], ["web/eval.html", "src/eval.html.js", "EVAL_HTML"], ["web/wireframes.html", "src/wireframes.html.js", "WIRE_HTML"]]) {
  writeFileSync(out, `// Generated from ${src} by build.mjs. Edit the HTML, then run: node build.mjs\nexport const ${name} = ${JSON.stringify(readFileSync(src, "utf8"))};\n`);
}
