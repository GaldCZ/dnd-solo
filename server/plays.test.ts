import { describe, expect, it } from 'vitest';
import { normalizeCode, PLAYER_ID_RE } from './players';
import { GAME_ID_RE } from './plays';

describe('kód hráče', () => {
  it('přijme různé zápisy téhož kódu', () => {
    expect(normalizeCode('VLK-4821')).toBe('VLK-4821');
    expect(normalizeCode(' vlk 4821 ')).toBe('VLK-4821');
    expect(normalizeCode('Medvěd–0042')).toBe('MEDVED-0042');
  });

  it('nesmysl nepřevede na platný kód', () => {
    expect(normalizeCode('')).toBe('');
    expect(normalizeCode('4821')).toBe('');
    expect(normalizeCode('VLK-48')).toBe('');
  });
});

describe('ID v cestách k souborům', () => {
  it('nepustí cestu ven ze složky dat', () => {
    expect(GAME_ID_RE.test('../../etc/passwd')).toBe(false);
    expect(PLAYER_ID_RE.test('../x')).toBe(false);
    expect(PLAYER_ID_RE.test('3f2a9c1e-1234-4abc-9def-001122334455')).toBe(true);
  });
});

describe('fronta kroků', () => {
  it('odmítnutý krok neshodí další kroky ani proces', async () => {
    const { serialize } = await import('./plays');
    const order: string[] = [];
    const failing = serialize('t', async () => {
      order.push('a');
      throw new Error('odmítnuto');
    });
    const ok = serialize('t', async () => {
      order.push('b');
      return 'ok';
    });
    await expect(failing).rejects.toThrow('odmítnuto');
    await expect(ok).resolves.toBe('ok');
    expect(order).toEqual(['a', 'b']);
  });
});
