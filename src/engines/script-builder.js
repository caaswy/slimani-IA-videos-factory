'use strict';

function buildProductionScript(analysis, options = {}) {
  if (!analysis || typeof analysis !== 'object') throw new TypeError('AI analysis is required.');
  const source = typeof analysis.narrationText === 'string' ? analysis.narrationText.trim() : '';
  if (!source) throw new Error('The AI analysis does not contain English narration.');
  if (source.length > 12000) throw new Error('English narration must not exceed 12000 characters.');
  if (!Array.isArray(analysis.scenes) || analysis.scenes.length < 1 || analysis.scenes.length > 12) {
    throw new Error('The AI analysis must contain 1–12 scenes.');
  }
  const defaultDuration = Number.isFinite(options.sceneDurationSeconds) ? options.sceneDurationSeconds : 5;
  const storyboard = analysis.scenes.map((scene, index) => {
    const imagePrompt = typeof scene.imagePrompt === 'string' ? scene.imagePrompt.trim() : '';
    if (!imagePrompt) throw new Error('AI scene ' + (index + 1) + ' is missing an original image prompt.');
    if (imagePrompt.length > 4000) throw new Error('AI scene ' + (index + 1) + ' image prompt must not exceed 4000 characters.');
    const duration = Number.isFinite(scene.durationSeconds) ? scene.durationSeconds : defaultDuration;
    if (duration <= 0 || duration > 30) throw new Error('AI scene ' + (index + 1) + ' has an invalid duration.');
    return {
      title: typeof scene.visualDescription === 'string' ? scene.visualDescription.slice(0, 160) : 'Original scene ' + (index + 1),
      imagePrompt,
      durationSeconds: duration
    };
  });
  return {
    language: 'en',
    title: typeof analysis.title === 'string' ? analysis.title.slice(0, 120) : 'New video',
    summary: typeof analysis.summary === 'string' ? analysis.summary : '',
    storyboard,
    narrationText: source,
    sourceFootagePolicy: 'Source video is for analysis only. Final visuals must be newly generated.',
    approvalRequired: true
  };
}

module.exports = { buildProductionScript };
