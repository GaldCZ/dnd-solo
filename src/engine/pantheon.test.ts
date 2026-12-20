import { describe, expect, it } from 'vitest';
import { cleanPantheon, DEFAULT_PANTHEON, DEFAULT_TOLKIEN_PANTHEON, linkKey, pantheonError, slugifyDeity, type Pantheon } from './pantheon';

const copy = (): Pantheon => structuredClone(DEFAULT_PANTHEON);

describe('panteon', () => {
  it('výchozí panteon je platný', () => {
    expect(pantheonError(DEFAULT_PANTHEON)).toBeNull();
  });

  it('jména se dají napsat česky a bez zvláštních znaků', () => {
    for (const d of DEFAULT_PANTHEON.deities) {
      expect(d.name).toMatch(/^[A-Za-zÁ-ž]+$/);
    }
  });

  it('odmítne vazbu na neexistujícího boha, vazbu na sebe a duplicitu', () => {
    const missing = copy();
    missing.links.push({ from: 'talorin', to: 'nikdo', kind: 'kin' });
    expect(pantheonError(missing)).toMatch(/neexistujícímu/);

    const self = copy();
    self.links.push({ from: 'talorin', to: 'talorin', kind: 'kin' });
    expect(pantheonError(self)).toMatch(/sám na sebe/);

    const dup = copy();
    dup.links.push({ from: 'orondil', to: 'mirvena', kind: 'kin' }); // spřízněnost už existuje opačným směrem
    expect(pantheonError(dup)).toMatch(/dvakrát/);
  });

  it('odmítne zdvojené ID, prázdné jméno a neznámý řád', () => {
    const dupId = copy();
    dupId.deities.push({ ...dupId.deities[0] });
    expect(pantheonError(dupId)).toMatch(/Zdvojené ID/);

    const noName = copy();
    noName.deities[0].name = '  ';
    expect(pantheonError(noName)).toMatch(/nemá jméno/);

    const tier = copy();
    (tier.deities[0] as { tier: string }).tier = 'titan';
    expect(pantheonError(tier)).toMatch(/řád/);
  });

  it('spřízněnost nemá směr, služba ano', () => {
    expect(linkKey({ from: 'a', to: 'b', kind: 'kin' })).toBe(linkKey({ from: 'b', to: 'a', kind: 'kin' }));
    expect(linkKey({ from: 'a', to: 'b', kind: 'serves' })).not.toBe(linkKey({ from: 'b', to: 'a', kind: 'serves' }));
  });

  it('čištění ořízne mezery a polohu ukládá jen celou', () => {
    const p = copy();
    p.deities[0].name = '  Elumar ';
    p.deities[0].x = 10.6;
    p.deities[0].y = 20.2;
    p.deities[1].x = 5; // y chybí, poloha se zahodí
    const c = cleanPantheon(p);
    expect(c.deities[0]).toMatchObject({ name: 'Elumar', x: 11, y: 20 });
    expect(c.deities[1]).not.toHaveProperty('x');
  });

  it('každý Průvodce je totožný s právě jedním Duchem Západu', () => {
    const tier = (id: string) => DEFAULT_PANTHEON.deities.find((d) => d.id === id)?.tier;
    const guides = DEFAULT_PANTHEON.deities.filter((d) => d.tier === 'guide');
    const spirits = DEFAULT_PANTHEON.deities.filter((d) => d.tier === 'spirit');
    expect(guides).toHaveLength(7);
    expect(spirits).toHaveLength(7);
    const same = DEFAULT_PANTHEON.links.filter((l) => l.kind === 'same');
    for (const g of guides) {
      const partners = same.filter((l) => l.from === g.id || l.to === g.id).map((l) => (l.from === g.id ? l.to : l.from));
      expect(partners).toHaveLength(1);
      expect(tier(partners[0])).toBe('spirit');
    }
  });

  it('„=“ nemá směr', () => {
    expect(linkKey({ from: 'a', to: 'b', kind: 'same' })).toBe(linkKey({ from: 'b', to: 'a', kind: 'same' }));
    const dup = copy();
    dup.links.push({ from: 'cuwinala', to: 'lindoriel', kind: 'same' });
    expect(pantheonError(dup)).toMatch(/dvakrát/);
  });

  it('ID z jména je bez diakritiky a jedinečné', () => {
    expect(slugifyDeity('Kširavani', [])).toBe('ksiravani');
    expect(slugifyDeity('Nový bůh', ['novy-buh'])).toBe('novy-buh-2');
    expect(slugifyDeity('???', [])).toBe('buh');
  });

  it('Panteon Sindar je platný, má 14 Mocných a Neiri slouží Mocným', () => {
    const p = DEFAULT_TOLKIEN_PANTHEON;
    expect(pantheonError(p)).toBeNull();
    const main = p.deities.filter((d) => d.region !== 'west');
    expect(main.filter((d) => d.tier === 'mighty')).toHaveLength(14);
    for (const m of main.filter((d) => d.tier === 'guide')) {
      const master = p.links.find((l) => l.kind === 'serves' && l.from === m.id);
      expect(p.deities.find((d) => d.id === master?.to)?.tier).toBe('mighty');
    }
  });

  it('v Panteonu Sindar má každý Mocný a Průvodce západní jméno', () => {
    const p = DEFAULT_TOLKIEN_PANTHEON;
    for (const d of p.deities.filter((x) => x.region !== 'west' && (x.tier === 'mighty' || x.tier === 'guide'))) {
      const twin = p.links.find((l) => l.kind === 'same' && l.from === d.id);
      const west = p.deities.find((x) => x.id === twin?.to);
      expect(west?.region, d.name).toBe('west');
      expect(west?.tier).toBe(d.tier);
      expect(west?.domain).toBe(d.domain);
    }
  });
});
