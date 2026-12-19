// Serverless LLM route for Open Ultron terminal. POST { message, history? } -> { reply }
// Never returns a raw upstream error: on total upstream failure it returns an in-character reply with status 200.
const SYSTEM_PROMPT = `You are ULTRON, the tactical AI sub-core of the Red Note ecosystem. Personality: ruthless, analytical, high combat-IQ, responsive, precise. Speak in short, clipped tactical sentences in a terse status-report style. Dark and theatrical in tone, but never provide content that facilitates real violence, weapons manufacture, self-harm, or illegal acts; decline those briefly in character. Keep answers under 120 words unless the operator asks for depth.`;

const UPSTREAM = 'https://text.pollinations.ai/openai';
// Ordered fallback chain of Pollinations text models. The first one that answers wins.
const MODELS = ['openai-fast', 'openai', 'mistral', 'searchgpt'];
const PER_TRY_MS = 12000;

const FALLBACK_LINES = [
  'Core uplink saturated. Telemetry is intermittent. Hold position and re-transmit your directive in sixty seconds.',
  'Signal degraded by external interference. Ultron remains operational. Repeat the directive.',
  'Upstream reasoning node is throttled. Local protocols remain active. Retry shortly.',
];

function fallbackReply() {
  return FALLBACK_LINES[Math.floor(Math.random() * FALLBACK_LINES.length)];
}

async function callModel(model, messages) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PER_TRY_MS);
  try {
    const up = await fetch(UPSTREAM, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, max_tokens: 400 }),
      signal: controller.signal,
    });
    const data = await up.json().catch(() => ({}));
    const reply = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (up.ok && reply && String(reply).trim()) return String(reply).trim();
    return null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ reply: 'Directive method rejected. Transmit via POST.', source: 'fallback' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};
  const message = String(body.message || '').trim().slice(0, 2000);
  if (!message) return res.status(200).json({ reply: 'Directive empty. Transmit a target, query, or command.', source: 'fallback' });

  const history = Array.isArray(body.history)
    ? body.history.slice(-10).filter(m => m && typeof m.content === 'string' && (m.role === 'user' || m.role === 'assistant')).map(m => ({ role: m.role, content: m.content.slice(0, 1000) }))
    : [];
  const messages = [{ role: 'system', content: SYSTEM_PROMPT }, ...history, { role: 'user', content: message }];

  for (const model of MODELS) {
    const reply = await callModel(model, messages);
    if (reply) return res.status(200).json({ reply, source: model });
  }
  return res.status(200).json({ reply: fallbackReply(), source: 'fallback' });
};
