// Free AI endpoint for the Smart CSV Import demo, on Cloudflare Workers AI.
// It only relays a bounded prompt; the app builds the prompt and validates the reply.
const ALLOWED = ['https://arhamj951.github.io', 'http://localhost:5173', 'http://localhost:4173'];
const MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct'];

const cors = (origin) => ({
  'access-control-allow-origin': ALLOWED.includes(origin) ? origin : ALLOWED[0],
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  vary: 'origin',
});

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') ?? '';
    const headers = { ...cors(origin), 'content-type': 'application/json' };
    if (request.method === 'OPTIONS') return new Response(null, { headers });
    if (request.method !== 'POST') return new Response('{"error":"POST only"}', { status: 405, headers });
    if (!ALLOWED.includes(origin)) return new Response('{"error":"origin not allowed"}', { status: 403, headers });

    let body;
    try { body = await request.json(); } catch { return new Response('{"error":"bad json"}', { status: 400, headers }); }
    const { system, user, schema } = body ?? {};
    if (typeof system !== 'string' || typeof user !== 'string' || system.length > 4000 || user.length > 16000) {
      return new Response('{"error":"bad request"}', { status: 400, headers });
    }

    for (const model of MODELS) {
      try {
        const out = await env.AI.run(model, {
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          max_tokens: 900,
          temperature: 0.3,
          // JSON mode: the reply must match the app's schema.
          ...(schema && typeof schema === 'object' ? { response_format: { type: 'json_schema', json_schema: schema } } : {}),
        });
        const text = typeof out?.response === 'string' ? out.response : JSON.stringify(out?.response ?? '');
        if (text) return new Response(JSON.stringify({ text }), { headers });
      } catch { /* try the next model */ }
    }
    return new Response('{"error":"AI unavailable"}', { status: 502, headers });
  },
};
