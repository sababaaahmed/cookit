// pipeline.js - the full "cook" of a design:
// 1) Azure AI Vision reads the text (if set up)  2) the browser measures the
// image  3) the server's review engine (plus Azure OpenAI, if set up) writes
// the suggestion cards.
import { api } from '../api.js';
import { analyzeDesign, loadImage } from './analyze.js';

export async function cook(designId, themeId, onStep = () => {}) {
  onStep('vision');
  const vision = await api(`/designs/${designId}/vision`, { method: 'POST' }).catch(() => ({ lines: null }));
  onStep('measure');
  const img = await loadImage(`/api/designs/${designId}/image`);
  const features = await analyzeDesign(img, vision);
  onStep('review');
  const out = await api(`/designs/${designId}/review`, { method: 'POST', body: { features, themeId } });
  onStep('done');
  return { ...out, vision };
}
