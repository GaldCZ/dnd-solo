import { useEffect, useState } from 'react';
import type { Effects, Story } from '../engine/types';

/** Seznam příznaků oddělených čárkou; ukládá se až při opuštění pole. */
export function FlagsInput({
  value,
  onChange,
  placeholder,
  listId,
}: {
  value?: string[];
  onChange: (v: string[] | undefined) => void;
  placeholder?: string;
  listId?: string;
}) {
  const joined = (value ?? []).join(', ');
  const [text, setText] = useState(joined);
  useEffect(() => setText(joined), [joined]);
  return (
    <input
      value={text}
      list={listId}
      placeholder={placeholder ?? 'např. ma_klic, vi_o_havranovi'}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const flags = text
          .split(',')
          .map((f) => f.trim().replace(/\s+/g, '_'))
          .filter(Boolean);
        onChange(flags.length ? [...new Set(flags)] : undefined);
      }}
    />
  );
}

export function NumberInput({
  value,
  onChange,
  placeholder,
  min,
  max,
}: {
  value?: number;
  onChange: (v: number | undefined) => void;
  placeholder?: string;
  min?: number;
  max?: number;
}) {
  return (
    <input
      type="number"
      inputMode="numeric"
      value={value ?? ''}
      placeholder={placeholder}
      min={min}
      max={max}
      onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
    />
  );
}

/** Výběr cílové scény, s možností rovnou založit novou. */
export function SceneSelect({
  story,
  value,
  onChange,
  onCreate,
}: {
  story: Story;
  value?: string;
  onChange: (id: string) => void;
  onCreate: () => string | null;
}) {
  const missing = value && !(value in story.scenes);
  return (
    <select
      value={value ?? ''}
      className={!value || missing ? 'is-invalid' : ''}
      onChange={(e) => {
        if (e.target.value === '__new__') {
          const id = onCreate();
          if (id) onChange(id);
        } else onChange(e.target.value);
      }}
    >
      <option value="" disabled>
        Vyber scénu…
      </option>
      {missing && <option value={value}>{value} (neexistuje)</option>}
      {Object.entries(story.scenes).map(([id, s]) => (
        <option key={id} value={id}>
          {s.title || id} ({id})
        </option>
      ))}
      <option value="__new__">＋ Nová scéna…</option>
    </select>
  );
}

export function effectsSummary(e?: Effects): string {
  if (!e) return 'žádné';
  const parts: string[] = [];
  if (e.damage) parts.push(`zranění ${e.damage}`);
  if (e.heal) parts.push(`léčení ${e.heal}`);
  if (e.fate) parts.push(`osud ${e.fate > 0 ? '+' : ''}${e.fate}`);
  if (e.setFlags?.length) parts.push(`nastaví ${e.setFlags.join(', ')}`);
  if (e.clearFlags?.length) parts.push(`zruší ${e.clearFlags.join(', ')}`);
  return parts.join('; ') || 'žádné';
}

export function EffectsEditor({
  value,
  onChange,
  label = 'Efekty',
}: {
  value?: Effects;
  onChange: (e: Effects | undefined) => void;
  label?: string;
}) {
  const e = value ?? {};
  const set = (patch: Partial<Effects>) => {
    const next = { ...e, ...patch };
    for (const k of Object.keys(next) as (keyof Effects)[]) if (next[k] === undefined || next[k] === 0) delete next[k];
    onChange(Object.keys(next).length ? next : undefined);
  };
  return (
    <details className="effects" open={!!value}>
      <summary>
        {label}: <span className="muted">{effectsSummary(value)}</span>
      </summary>
      <div className="grid-effects">
        <label>
          Zranění
          <NumberInput value={e.damage} min={0} onChange={(v) => set({ damage: v })} />
        </label>
        <label>
          Léčení
          <NumberInput value={e.heal} min={0} onChange={(v) => set({ heal: v })} />
        </label>
        <label>
          Body osudu ±
          <NumberInput value={e.fate} onChange={(v) => set({ fate: v })} />
        </label>
        <label className="span-2">
          Nastavit příznaky
          <FlagsInput value={e.setFlags} listId="story-flags" onChange={(v) => set({ setFlags: v })} />
        </label>
        <label className="span-2">
          Zrušit příznaky
          <FlagsInput value={e.clearFlags} listId="story-flags" onChange={(v) => set({ clearFlags: v })} />
        </label>
      </div>
    </details>
  );
}

/** Všechny příznaky, které příběh někde nastavuje nebo vyžaduje – pro našeptávač. */
export function storyFlags(story: Story): string[] {
  const flags = new Set<string>();
  const addE = (e?: Effects) => [...(e?.setFlags ?? []), ...(e?.clearFlags ?? [])].forEach((f) => flags.add(f));
  for (const scene of Object.values(story.scenes)) {
    addE(scene.onEnter);
    for (const c of scene.choices ?? []) {
      addE(c.effects);
      addE(c.check?.success.effects);
      addE(c.check?.failure.effects);
      [...(c.requires ?? []), ...(c.hiddenIf ?? [])].forEach((f) => flags.add(f));
    }
  }
  return [...flags].sort();
}
