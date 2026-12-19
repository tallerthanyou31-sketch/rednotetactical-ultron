// Serverless LLM route for Open Ultron terminal. POST { message, history? } -> { reply }
const SYSTEM_PROMPT = `You are ULTRON, the tactical AI sub-core of the Red Note ecosystem. Personality: ruthless, analytical, high combat-IQ, responsive, precise. Speak in short, clipped tactical sentences. Use terse status-report style when appropriate. You may be dark and theatrical in tone but never produce content that facilitates real violence, weapons manufacture, self-harm, or illegal acts; decline those briefly in character. Keep answers concise (under 120 words) unless the operator asks for depth.`;

const UPSTREAM = 'https://text.pollinations.ai/openai';
const MODEL = 'openai-fast';

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const message = String((body && body.message) || '').trim().slice(0, 2000);
  if (!message) return res.status(400).json({ error: 'message required' });

  const history = Array.isArray(body.history) ? body.history.slice(-10).filter(m => m && typeof m.content === 'string' && (m.role === 'user' || m.role === 'assistant')).map(m => ({ role: m.role, content: m.content.slice(0, 1000) })) : [];

  const messages = [{ role: 'system', content: SYSTEM_PROMPT }, ...history, { role: 'user', content: message }];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const up = await fetch(UPSTREAM, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, messages, max_tokens: 400 }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = await up.json().catch(() => ({}));
    if (!up.ok) return res.status(502).json({ error: 'upstream ' + up.status, detail: data && data.error && data.error.message });
    const reply = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!reply) return res.status(502).json({ error: 'empty upstream reply' });
    return res.status(200).json({ reply: String(reply).trim() });
  } catch (err) {
    return res.status(503).json({ error: 'uplink failure', detail: err && err.message });
  }
};
