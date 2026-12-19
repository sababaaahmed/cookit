// azure.js - optional Azure AI services.
// Both are used only when their keys are in .env AND the admin has them
// switched on. Without them cook.it still works: the browser measures colors
// and contrast itself and the review engine writes the explanations.
//
//   Azure AI Vision (Image Analysis 4.0): reads the text in the design, with
//   bounding boxes, and writes a one-line caption.
//   Azure OpenAI (chat completions): rewrites the theme half of each "Why?"
//   in plain language and writes a two-sentence summary of the review.

const fetchJson = async (url, opts, ms = 20000) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    const body = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
    return JSON.parse(body);
  } finally {
    clearTimeout(t);
  }
};

const visionConfigured = () => !!(process.env.AZURE_VISION_ENDPOINT && process.env.AZURE_VISION_KEY);
const openaiConfigured = () => !!(process.env.AZURE_OPENAI_ENDPOINT && process.env.AZURE_OPENAI_KEY && process.env.AZURE_OPENAI_DEPLOYMENT);

async function analyzeImage(buffer) {
  const base = process.env.AZURE_VISION_ENDPOINT.replace(/\/+$/, '');
  const call = (features) =>
    fetchJson(`${base}/computervision/imageanalysis:analyze?api-version=2024-02-01&features=${features}`, {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': process.env.AZURE_VISION_KEY, 'Content-Type': 'application/octet-stream' },
      body: buffer,
    });
  let data;
  try {
    data = await call('caption,read');
  } catch (e) {
    // captions are only offered in some Azure regions; fall back to text only
    data = await call('read');
  }
  const lines = [];
  for (const block of data.readResult?.blocks || []) {
    for (const line of block.lines || []) {
      const xs = line.boundingPolygon.map((p) => p.x), ys = line.boundingPolygon.map((p) => p.y);
      const x = Math.min(...xs), y = Math.min(...ys);
      lines.push({ text: line.text, box: [x, y, Math.max(...xs) - x, Math.max(...ys) - y] });
    }
  }
  return {
    caption: data.captionResult?.text || null,
    width: data.metadata?.width,
    height: data.metadata?.height,
    lines,
  };
}

async function explain({ theme, caption, suggestions }) {
  const base = process.env.AZURE_OPENAI_ENDPOINT.replace(/\/+$/, '');
  const version = process.env.AZURE_OPENAI_API_VERSION || '2024-06-01';
  const url = `${base}/openai/deployments/${process.env.AZURE_OPENAI_DEPLOYMENT}/chat/completions?api-version=${version}`;
  const items = suggestions.map((s) => ({ id: s.id, title: s.title, rule: s.ruleWhy, theme: s.themeWhy, fix: s.fixText }));
  const data = await fetchJson(url, {
    method: 'POST',
    headers: { 'api-key': process.env.AZURE_OPENAI_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      temperature: 0.4,
      max_tokens: 900,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are the voice of cook.it, a design review tool where the designer stays in charge. ' +
            'Rewrite only the "theme" explanation of each suggestion: one friendly sentence, max 25 words, ' +
            'that says why the change helps the chosen style theme. Never claim the change is required, never invent measurements. ' +
            'Also write "summary": two short sentences on how the design fits the theme overall. ' +
            'Reply as JSON: {"summary": string, "items": [{"id": string, "theme": string}]}.',
        },
        { role: 'user', content: JSON.stringify({ theme: { name: theme.name, description: theme.description }, caption, suggestions: items }) },
      ],
    }),
  });
  const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}');
  return { summary: parsed.summary || null, why: Object.fromEntries((parsed.items || []).map((i) => [i.id, i.theme])) };
}

module.exports = { visionConfigured, openaiConfigured, analyzeImage, explain };
