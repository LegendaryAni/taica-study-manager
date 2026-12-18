const { RESPONSE_SCHEMA, validateInput, buildPrompt, sanitizePlan, extractText } = require('./_plan-core');

const DEFAULT_MODEL = 'gemini-2.5-flash';
const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60 * 1000;
const hits = new Map();

// 只在同一個執行個體內有效，用來擋短時間內的連續請求
function isRateLimited(ip, now = Date.now()) {
  const recent = (hits.get(ip) || []).filter((time) => now - time < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_LIMIT;
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  return (typeof forwarded === 'string' ? forwarded.split(',')[0] : '').trim() || 'unknown';
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: '只接受 POST。' });
  }

  if (isRateLimited(clientIp(req))) {
    return res.status(429).json({ error: '請求太頻繁，請稍等一分鐘再試。' });
  }

  const input = validateInput(req.body);
  if (input.error) return res.status(400).json({ error: input.error });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'AI 服務尚未設定。' });

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  try {
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: buildPrompt(input.goal, input.today) }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!upstream.ok) {
      console.error('Gemini error', upstream.status, (await upstream.text()).slice(0, 500));
      const status = upstream.status === 429 ? 429 : 502;
      return res.status(status).json({ error: status === 429 ? 'AI 今天的免費額度用完了。' : 'AI 服務暫時沒有回應。' });
    }

    const plan = sanitizePlan(JSON.parse(extractText(await upstream.json())), input.today);
    return res.status(200).json({ source: 'ai', model, ...plan });
  } catch (error) {
    console.error('plan failed', error);
    return res.status(502).json({ error: 'AI 服務暫時沒有回應。' });
  }
};
