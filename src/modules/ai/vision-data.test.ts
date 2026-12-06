import { describe, expect, it } from 'vitest';
import { formatScore, parseVisionResult, toPixels, words } from './vision-data';

const SAMPLE = JSON.stringify({
  scene: { setting: 'forest', weather: 'snowy', extra: { nested: true } },
  objects: [
    { id: 2, name: 'bear', bbox: [207, 239, 929, 855], score: 0.854, mask: [10, 10, 20, 10, 20, 20], position: 'center', description: { color: 'brown', posture: 'standing' } },
    { id: 3, name: 'snow', bbox: [6, 619, 997, 982], score: 0.466, mask: [1, 2, 3], position: 'ground', description: {} },
    'not an object',
  ],
  text: [{ string: 'OPEN', bbox: [371, 296, 634, 439], score: 0.778 }, { string: '', bbox: [0, 0, 1, 1] }],
  relations: [{ subject: 2, predicate: 'standing_on', object: 3 }, { subject: 9, predicate: 'near', object: 3 }],
  reasoning: 'lang: en | brown bear standing on snow',
});

describe('vision result', () => {
  it('reads the scene, objects, text, relations, and reasoning', () => {
    const result = parseVisionResult(SAMPLE);
    expect(result?.scene).toEqual([['setting', 'forest'], ['weather', 'snowy']]);
    expect(result?.objects).toEqual([
      { id: 2, name: 'bear', box: [207, 239, 929, 855], score: 0.854, outline: [10, 10, 20, 10, 20, 20], position: 'center', details: [['color', 'brown'], ['posture', 'standing']] },
      { id: 3, name: 'snow', box: [6, 619, 997, 982], score: 0.466, outline: [], position: 'ground', details: [] },
    ]);
    expect(result?.text).toEqual([{ text: 'OPEN', box: [371, 296, 634, 439], score: 0.778 }]);
    expect(result?.relations).toEqual(['bear standing on snow']);
    expect(result?.reasoning).toBe('lang: en | brown bear standing on snow');
  });

  it('accepts a result with only some sections, and rejects a result that is not JSON', () => {
    expect(parseVisionResult('{"text":[]}')).toEqual({ scene: [], objects: [], text: [], relations: [], reasoning: '' });
    expect(parseVisionResult('not json')).toBeNull();
    expect(parseVisionResult('[1,2]')).toBeNull();
  });

  it('turns the 0 to 1000 scale into pixels, and formats scores and words', () => {
    expect(toPixels(500, 960)).toBe(480);
    expect(toPixels(1200, 686)).toBe(686);
    expect(toPixels(-5, 686)).toBe(0);
    expect(formatScore(0.854)).toBe('85%');
    expect(formatScore(null)).toBe('');
    expect(words('standing_on ')).toBe('standing on');
  });
});
