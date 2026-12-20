import { describe, expect, it } from 'vitest';
import { storyShapeError } from '../../server/store';
import { validateStory } from '../engine/game';
import type { Story } from '../engine/types';
import { normalizeStory } from './adminApi';

const story: Story = {
  id: 'test',
  title: 'Test',
  intro: '',
  start: 'zacatek',
  deathScene: 'smrt',
  scenes: {
    zacatek: { title: 'Začátek', mood: 'night', text: ['Text.'], choices: [{ label: 'Dál', goto: 'nova_scena' }] },
    nova_scena: { title: '', mood: 'night', text: [''], choices: [{ label: '', goto: '' }] },
    smrt: { title: 'Konec', mood: 'cave', text: ['Konec.'], ending: 'defeat' },
  },
};

describe('ukládání konceptu', () => {
  it('rozpracovanou scénu bez názvu a textu jde uložit', () => {
    const normalized = normalizeStory(story);
    expect(storyShapeError(normalized, 'test')).toBeNull();
    expect(normalized.scenes.nova_scena.title).toBe('');
    expect(normalized.scenes.nova_scena.text).toEqual([]);
    expect(normalized.scenes.nova_scena.choices![0].label).toBe('');
  });

  it('zveřejnění ale scénu bez názvu nepustí', () => {
    expect(validateStory(normalizeStory(story))).toContain('nova_scena: scéna nemá název.');
  });

  it('ID scény s podtržítkem na začátku server přijme', () => {
    const s = normalizeStory({ ...story, scenes: { ...story.scenes, _x: story.scenes.smrt } });
    expect(storyShapeError(s, 'test')).toBeNull();
  });
});
