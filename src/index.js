// Snap & Diagnose – starter Worker. The full app replaces this file.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ ok: true, geminiKeySet: Boolean(env.GEMINI_KEY) });
    }
    return new Response(
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Snap & Diagnose</title>
<body style="font-family:system-ui,sans-serif;max-width:420px;margin:60px auto;padding:0 20px">
<h1>Snap &amp; Diagnose</h1><p>Deploy works. The app is on its way.</p></body>`,
      { headers: { "content-type": "text/html; charset=utf-8" } }
    );
  },
};
