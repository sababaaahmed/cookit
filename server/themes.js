// themes.js - the default style themes.
// Each theme is a rubric: a written description (used in the "Why?" text and
// sent to Azure OpenAI) plus measurable targets that the review engine checks.
//   sat / light : allowed range (0-1) for the saturation and lightness of the
//                 design's accent colors (light is checked on the background)
//   maxColors   : how many distinct accent colors are allowed
//   space       : allowed share of the canvas that is empty
//   texture     : minimum "grit" (edge energy), 0 = not checked

const DEFAULT_THEMES = [
  {
    id: 'vibrant', name: 'Vibrant', swatch: ['#E4002B', '#FFB400', '#0057FF'],
    description: 'Bold, saturated color with strong contrast. Energetic and loud, made to be noticed from across the room.',
    sat: [0.55, 1], light: [0.05, 0.75], maxColors: 6, space: [0.15, 0.55], texture: 0,
  },
  {
    id: 'pastel', name: 'Pastel', swatch: ['#F6C6D0', '#C9E4DE', '#DCD3F5'],
    description: 'Soft, light, low-saturation color. Calm and friendly, with plenty of air around things.',
    sat: [0.15, 0.6], light: [0.72, 0.96], maxColors: 5, space: [0.3, 0.7], texture: 0,
  },
  {
    id: 'minimal', name: 'Minimal', swatch: ['#FFFFFF', '#1C1B19', '#D9D2C1'],
    description: 'Few colors, lots of empty space and one clear focal point. Every element has to earn its place.',
    sat: [0, 0.5], light: [0.02, 0.99], maxColors: 2, space: [0.45, 0.9], texture: 0,
  },
  {
    id: 'grungy', name: 'Grungy', swatch: ['#2B2622', '#8C6A4F', '#C2B8A3'],
    description: 'Dark, gritty and textured. Rough edges, muted color and a hand-made feel.',
    sat: [0.05, 0.5], light: [0.03, 0.45], maxColors: 6, space: [0.05, 0.4], texture: 0.12,
  },
  {
    id: 'compact', name: 'Compact', swatch: ['#1C1B19', '#3A6EA5', '#F2F2F2'],
    description: 'Dense and efficient. Lots of information in little space, tight spacing and clear hierarchy.',
    sat: [0, 0.7], light: [0.02, 0.99], maxColors: 5, space: [0.05, 0.3], texture: 0,
  },
  {
    id: 'corporate', name: 'Corporate', swatch: ['#1F4E8C', '#FFFFFF', '#8A94A6'],
    description: 'Trustworthy and restrained. Cool, moderately saturated colors, generous margins and a calm layout.',
    sat: [0.2, 0.65], light: [0.3, 0.99], maxColors: 3, space: [0.3, 0.65], texture: 0,
  },
];

module.exports = { DEFAULT_THEMES };
