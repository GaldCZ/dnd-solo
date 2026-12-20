import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../api';
import {
  cleanPantheon,
  type Deity,
  linkKey,
  LINK_KINDS,
  type LinkKind,
  NAME_MAX,
  type Pantheon,
  PANTHEON_SETS,
  type PantheonSet,
  pantheonError,
  type PantheonLink,
  REGIONS,
  slugifyDeity,
  TEXT_MAX,
  TIERS,
} from '../engine/pantheon';
import { adminApi } from './adminApi';

const W = 124;
const H = 50;
const GAP = 12;
const PAD = 24;
const MIN_WIDTH = 1000;

interface Props {
  set: PantheonSet;
  pantheon: Pantheon;
  onSaved: (p: Pantheon) => void;
  onDirtyChange: (dirty: boolean) => void;
}

type Sel = { kind: 'god'; id: string } | { kind: 'link'; key: string } | null;

function rowOf(d: Deity): number {
  if (d.tier === 'creator') return 0;
  if (d.tier === 'mighty') return 1;
  if (d.tier === 'guide') return 2;
  if (d.tier === 'spirit') return 3;
  return 0;
}

const PER_LINE = 7;
const TOP = 34;
const LINE_GAP = 34;
const ROW_GAP = 76;
const TWIN_GAP = 30;

/**
 * Mocné rozdělí do skupin spřízněných (manželé, sourozenci), aby stáli vedle sebe.
 * Skupiny, kterým někdo slouží, jdou na konec, tedy do posledního řádku těsně nad Průvodce.
 */
function mightyOrder(list: Deity[], links: PantheonLink[]): Deity[] {
  const ids = new Set(list.map((d) => d.id));
  const byId = new Map(list.map((d) => [d.id, d]));
  const servants = (id: string) => links.filter((l) => l.kind === 'serves' && l.to === id).length;
  const done = new Set<string>();
  const groups: Deity[][] = [];
  for (const d of list) {
    if (done.has(d.id)) continue;
    const group: Deity[] = [];
    const visit = (id: string) => {
      if (done.has(id)) return;
      done.add(id);
      group.push(byId.get(id)!);
      for (const l of links) {
        if (l.kind !== 'kin') continue;
        const other = l.from === id ? l.to : l.to === id ? l.from : null;
        if (other && ids.has(other)) visit(other);
      }
    };
    visit(d.id);
    groups.push(group);
  }
  const weight = (g: Deity[]) => g.reduce((n, d) => n + servants(d.id), 0);
  return groups
    .map((g, i) => ({ g, i, w: weight(g) }))
    .sort((x, y) => x.w - y.w || x.i - y.i)
    .flatMap((x) => x.g);
}

/** Rozloží řádek uzlů co nejblíž jejich kotvám (x pána nebo protějšku) tak, aby se nepřekrývaly. */
function placeLine(line: { id: string; want: number }[], width: number) {
  const step = W + GAP;
  const sorted = [...line].sort((a, b) => a.want - b.want);
  const xs = sorted.map((n) => n.want);
  for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + step);
  const overflow = xs[xs.length - 1] - (width - PAD - W);
  if (overflow > 0) for (let i = 0; i < xs.length; i++) xs[i] -= overflow;
  for (let i = xs.length - 2; i >= 0; i--) xs[i] = Math.min(xs[i], xs[i + 1] - step);
  const under = PAD - xs[0];
  if (under > 0) for (let i = 0; i < xs.length; i++) xs[i] += under;
  return sorted.map((n, i) => ({ id: n.id, x: xs[i] }));
}

/** Západní jméno Mocného nebo Průvodce (stejný řád, oblast Západ, vazba „=“) → jeho protějšek. */
function westTwins(deities: Deity[], links: PantheonLink[]) {
  const byId = new Map(deities.map((d) => [d.id, d]));
  const twins = new Map<string, Deity>();
  for (const l of links) {
    if (l.kind !== 'same') continue;
    const a = byId.get(l.from);
    const b = byId.get(l.to);
    if (!a || !b || a.tier !== b.tier || (a.tier !== 'mighty' && a.tier !== 'guide')) continue;
    const [main, west] = a.region === 'west' ? [b, a] : [a, b];
    if (west.region === 'west' && main.region !== 'west' && !twins.has(main.id)) twins.set(main.id, west);
  }
  return twins;
}

function autoLayout(deities: Deity[], links: PantheonLink[]) {
  // Západní jména nestojí ve své řadě, ale hned pod protějškem, aby řady nebyly dvakrát delší.
  const twins = westTwins(deities, links);
  const twinIds = new Set([...twins.values()].map((d) => d.id));
  const rows = new Map<number, Deity[]>();
  for (const d of deities) if (!twinIds.has(d.id)) rows.set(rowOf(d), [...(rows.get(rowOf(d)) ?? []), d]);
  if (rows.has(1)) rows.set(1, mightyOrder(rows.get(1)!, links));

  // Dlouhé řady se zalomí, aby graf nebyl tak široký, že se písmo zmenší k nečitelnosti.
  const widest = Math.max(1, ...[...rows.values()].map((r) => Math.min(PER_LINE, r.length)));
  const width = Math.max(MIN_WIDTH, PAD * 2 + widest * (W + GAP) - GAP);
  const pos = new Map<string, { x: number; y: number }>();
  const rowY = new Map<number, number>();

  // Průvodce kotví pán (i přes jiného Průvodce), Ducha Západu jeho protějšek mezi Průvodci.
  const anchor = (d: Deity, depth = 0): number | undefined => {
    if (depth > 4) return undefined;
    const l =
      d.tier === 'spirit'
        ? links.find((x) => x.kind === 'same' && (x.from === d.id || x.to === d.id))
        : links.find((x) => x.kind === 'serves' && x.from === d.id);
    const other = l && (l.from === d.id ? l.to : l.from);
    if (!other) return undefined;
    const p = pos.get(other);
    if (p) return p.x;
    const od = deities.find((x) => x.id === other);
    return od ? anchor(od, depth + 1) : undefined;
  };

  let y = TOP;
  const placeTwins = (ids: string[]) => {
    const below = ids.filter((id) => twins.has(id));
    if (!below.length) return;
    y += H + TWIN_GAP;
    for (const id of below) pos.set(twins.get(id)!.id, { x: pos.get(id)!.x, y });
  };
  for (const row of [0, 1, 2, 3]) {
    const list = rows.get(row);
    if (!list?.length) continue;
    rowY.set(row, y);
    const fallen = list.filter((d) => d.tier === 'fallen');
    fallen.forEach((d, i) => pos.set(d.id, { x: width - PAD - W - (fallen.length - 1 - i) * (W + GAP), y }));
    const rest = list.filter((d) => d.tier !== 'fallen');
    if (row >= 2) {
      // Uzly s kotvou jdou pod ni; bez kotvy se zařadí na konec.
      const anchored = rest.map((d, i) => ({ id: d.id, want: anchor(d) ?? width + i }));
      anchored.sort((a, b) => a.want - b.want);
      for (let i = 0; i < anchored.length; i += PER_LINE) {
        const placed = placeLine(anchored.slice(i, i + PER_LINE), width);
        for (const n of placed) pos.set(n.id, { x: n.x, y });
        placeTwins(placed.map((n) => n.id));
        if (i + PER_LINE < anchored.length) y += H + LINE_GAP;
      }
    } else {
      // Tvůrce doprostřed volného místa vlevo od Falešného hlasu.
      const free = row === 0 && fallen.length ? width - PAD - fallen.length * (W + GAP) - GAP * 3 : width;
      for (let i = 0; i < rest.length; i += PER_LINE) {
        const line = rest.slice(i, i + PER_LINE);
        const start = (free - (line.length * (W + GAP) - GAP)) / 2;
        line.forEach((d, j) => pos.set(d.id, { x: start + j * (W + GAP), y }));
        placeTwins(line.map((d) => d.id));
        if (i + PER_LINE < rest.length) y += H + LINE_GAP;
      }
    }
    y += H + ROW_GAP;
  }
  return { pos, width, rowY, height: y - ROW_GAP + PAD + 20 };
}

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

function edgePoint(c: { x: number; y: number }, to: { x: number; y: number }) {
  const dx = to.x - c.x;
  const dy = to.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const t = Math.min(dx ? W / 2 / Math.abs(dx) : Infinity, dy ? H / 2 / Math.abs(dy) : Infinity);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

export function PantheonEditor({ set, pantheon, onSaved, onDirtyChange }: Props) {
  const [draft, setDraft] = useState(pantheon);
  const [sel, setSel] = useState<Sel>(null);
  const [connect, setConnect] = useState<{ kind: LinkKind; from: string | null } | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const graphRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const dragRef = useRef<{ id: string; dx: number; dy: number; startX: number; startY: number; moved: boolean } | null>(null);

  useEffect(() => setDraft(pantheon), [pantheon]);

  const dirty = JSON.stringify(cleanPantheon(draft)) !== JSON.stringify(pantheon);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const { pos: auto, width: autoWidth, rowY, height: autoHeight } = useMemo(() => autoLayout(draft.deities, draft.links), [draft.deities, draft.links]);
  const pos = new Map<string, { x: number; y: number }>();
  for (const d of draft.deities) pos.set(d.id, d.x !== undefined && d.y !== undefined ? { x: d.x, y: d.y } : auto.get(d.id)!);
  const width = Math.max(autoWidth, ...[...pos.values()].map((p) => p.x + W + PAD));
  const height = Math.max(autoHeight, ...[...pos.values()].map((p) => p.y + H + PAD));

  const byId = new Map(draft.deities.map((d) => [d.id, d]));
  const selectedGod = sel?.kind === 'god' ? byId.get(sel.id) : undefined;
  const selectedLink = sel?.kind === 'link' ? draft.links.find((l) => linkKey(l) === sel.key) : undefined;

  const related = useMemo(() => {
    const ids = new Set<string>();
    if (selectedGod) {
      ids.add(selectedGod.id);
      for (const l of draft.links) {
        if (l.from === selectedGod.id) ids.add(l.to);
        if (l.to === selectedGod.id) ids.add(l.from);
      }
    } else if (selectedLink) {
      ids.add(selectedLink.from);
      ids.add(selectedLink.to);
    }
    return ids;
  }, [draft.links, selectedGod, selectedLink]);

  const setDeity = (id: string, patch: Partial<Deity>) =>
    setDraft((p) => ({ ...p, deities: p.deities.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));

  const addDeity = () => {
    const id = slugifyDeity('Nový bůh', draft.deities.map((d) => d.id));
    const deity: Deity = { id, name: 'Nový bůh', tier: 'guide', region: 'all', domain: '', symbol: '', gift: '', notes: '' };
    setDraft((p) => ({ ...p, deities: [...p.deities, deity] }));
    setSel({ kind: 'god', id });
    setStatus(null);
  };

  const removeDeity = (d: Deity) => {
    const count = draft.links.filter((l) => l.from === d.id || l.to === d.id).length;
    const extra = count ? ` Zmizí i ${count} vazeb.` : '';
    if (!window.confirm(`Smazat božstvo ${d.name}?${extra}`)) return;
    setDraft((p) => ({
      deities: p.deities.filter((x) => x.id !== d.id),
      links: p.links.filter((l) => l.from !== d.id && l.to !== d.id),
    }));
    setSel(null);
  };

  const addLink = (link: PantheonLink) => {
    if (link.from === link.to) return;
    if (draft.links.some((l) => linkKey(l) === linkKey(link))) {
      setStatus({ kind: 'error', text: 'Tahle vazba už existuje.' });
      setSel({ kind: 'link', key: linkKey(link) });
      return;
    }
    setDraft((p) => ({ ...p, links: [...p.links, link] }));
    setSel({ kind: 'link', key: linkKey(link) });
    setStatus(null);
  };

  const patchLink = (old: PantheonLink, next: PantheonLink) => {
    if (linkKey(old) !== linkKey(next) && draft.links.some((l) => linkKey(l) === linkKey(next))) {
      setStatus({ kind: 'error', text: 'Taková vazba už existuje.' });
      return;
    }
    setDraft((p) => ({ ...p, links: p.links.map((l) => (l === old ? next : l)) }));
    setSel({ kind: 'link', key: linkKey(next) });
    setStatus(null);
  };

  const removeLink = (link: PantheonLink) => {
    setDraft((p) => ({ ...p, links: p.links.filter((l) => l !== link) }));
    setSel(null);
  };

  const resetLayout = () => setDraft((p) => ({ ...p, deities: p.deities.map(({ x: _x, y: _y, ...d }) => d) }));

  const save = async () => {
    const error = pantheonError(draft);
    if (error) return setStatus({ kind: 'error', text: error });
    setSaving(true);
    setStatus(null);
    try {
      const saved = await adminApi.savePantheon(cleanPantheon(draft), set);
      onSaved(saved);
      setStatus({ kind: 'ok', text: 'Panteon uložen.' });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof ApiError ? err.message : 'Uložení selhalo.' });
    } finally {
      setSaving(false);
    }
  };

  // Graf na celou obrazovku přes Fullscreen API; kde chybí (iPhone), graf aspoň překryje stránku.
  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === graphRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFull = () => {
    if (!document.fullscreenEnabled) return setFull((f) => !f);
    if (document.fullscreenElement) void document.exitFullscreen();
    else void graphRef.current?.requestFullscreen().catch(() => setFull(true));
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveRef.current();
      }
      if (e.key === 'Escape') {
        setConnect((c) => c && { ...c, from: null });
        if (!document.fullscreenElement) setFull(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toSvg = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM();
    return m ? pt.matrixTransform(m.inverse()) : pt;
  };

  const onNodeDown = (e: React.PointerEvent, d: Deity) => {
    if (e.button !== 0) return;
    if (connect) {
      if (!connect.from) setConnect({ ...connect, from: d.id });
      else if (connect.from !== d.id) {
        addLink({ from: connect.from, to: d.id, kind: connect.kind });
        setConnect({ ...connect, from: null });
      }
      return;
    }
    const p = toSvg(e);
    const at = pos.get(d.id)!;
    dragRef.current = { id: d.id, dx: p.x - at.x, dy: p.y - at.y, startX: e.clientX, startY: e.clientY, moved: false };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setSel({ kind: 'god', id: d.id });
  };

  const onNodeMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
    drag.moved = true;
    const p = toSvg(e);
    setDeity(drag.id, {
      x: Math.min(Math.max(0, p.x - drag.dx), width - W),
      y: Math.min(Math.max(0, p.y - drag.dy), height - H),
    });
  };

  const onNodeUp = () => {
    dragRef.current = null;
  };

  const pairCount = new Map<string, number>();
  const edges = draft.links.map((l) => {
    const a = pos.get(l.from);
    const b = pos.get(l.to);
    const pair = [l.from, l.to].sort().join('|');
    const index = pairCount.get(pair) ?? 0;
    pairCount.set(pair, index + 1);
    if (!a || !b) return null;
    const ca = { x: a.x + W / 2, y: a.y + H / 2 };
    const cb = { x: b.x + W / 2, y: b.y + H / 2 };
    const p1 = edgePoint(ca, cb);
    const p2 = edgePoint(cb, ca);
    // Hrana mezi vzdálenými bohy ve stejné řadě se prohne nahoru, aby nevedla přes jména mezi nimi.
    const sameLine = Math.abs(ca.y - cb.y) < H && Math.abs(ca.x - cb.x) > W + GAP * 2;
    const arc = sameLine ? Math.min(90, Math.abs(ca.x - cb.x) * 0.18) * (p1.x < p2.x ? -1 : 1) : 0;
    const bend = arc + index * 36 * (arc ? Math.sign(arc) : 1);
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
    const cx = mx + (-(p2.y - p1.y) / len) * bend;
    const cy = my + ((p2.x - p1.x) / len) * bend;
    return { link: l, key: linkKey(l), mx: (p1.x + 2 * cx + p2.x) / 4, my: (p1.y + 2 * cy + p2.y) / 4, d: `M${p1.x},${p1.y} Q${cx},${cy} ${p2.x},${p2.y}` };
  });

  const linksOf = (id: string) => draft.links.filter((l) => l.from === id || l.to === id);
  const kindLabel = (k: LinkKind) => LINK_KINDS.find((x) => x.id === k)!.label;

  return (
    <div className="page-admin pantheon">
      <header className="page-admin-head">
        <div>
          <h2>{PANTHEON_SETS.find((x) => x.id === set)?.label}</h2>
          <p className="help">Tažením přesouváš božstva, kliknutím je upravuješ. „Propojit" vytvoří vazbu mezi dvěma kliknutími.</p>
        </div>
        <div className="editor-actions">
          {dirty && <span className="dirty">Neuložené změny</span>}
          <button type="button" className="btn btn-primary" disabled={!dirty || saving} onClick={save}>
            {saving ? 'Ukládám…' : 'Uložit panteon'}
          </button>
        </div>
      </header>
      {status && <p className={status.kind === 'ok' ? 'ok-text' : 'error-text'}>{status.text}</p>}

      <div className="pantheon-toolbar">
        <button type="button" className="btn btn-small" onClick={addDeity}>
          Nové božstvo
        </button>
        <span className="pantheon-connect">
          <button
            type="button"
            className={`btn btn-small ${connect ? 'is-on' : ''}`}
            aria-pressed={!!connect}
            onClick={() => setConnect(connect ? null : { kind: 'serves', from: null })}
          >
            {connect ? 'Konec propojování' : 'Propojit'}
          </button>
          {connect && (
            <>
              <select
                aria-label="Druh vazby"
                value={connect.kind}
                onChange={(e) => setConnect({ ...connect, kind: e.target.value as LinkKind })}
              >
                {LINK_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label} ({k.help})
                  </option>
                ))}
              </select>
              <span className="muted">
                {connect.from ? `Teď klikni na cíl. Začíná u: ${byId.get(connect.from)?.name}` : 'Klikni na první božstvo.'}
              </span>
            </>
          )}
        </span>
        <button type="button" className="btn btn-small" onClick={resetLayout}>
          Uspořádat znovu
        </button>
        <button type="button" className="btn btn-small" onClick={toggleFull}>
          Graf na celou obrazovku
        </button>
      </div>

      <p className="map-legend">
        <span className="lg lg-pserves">slouží</span>
        <span className="lg lg-popposes">stojí proti</span>
        <span className="lg lg-pkin">spřízněný</span>
        <span className="lg lg-psame">= totéž božstvo</span>
        {TIERS.map((t) => (
          <span key={t.id} className={`tier-dot tier-${t.id}`}>
            {t.plural}
          </span>
        ))}
      </p>

      <div className="pantheon-layout">
        <div ref={graphRef} className={`map-scroll pantheon-scroll ${full ? 'is-full' : ''}`}>
          {full && (
            <button type="button" className="btn btn-small pantheon-full-close" onClick={toggleFull}>
              Zavřít (Esc)
            </button>
          )}
          <svg
            ref={svgRef}
            className={`pantheon-map ${connect ? 'is-connecting' : ''}`}
            viewBox={`0 0 ${width} ${height}`}
            style={full ? { width: '100%', height: '100%' } : { width: '100%', minWidth: 760, aspectRatio: `${width} / ${height}` }}
            role="img"
            aria-label="Graf panteonu"
            onPointerDown={(e) => e.target === e.currentTarget && setSel(null)}
          >
            <defs>
              {(['serves', 'opposes'] as const).map((k) => (
                <marker key={k} id={`parrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0,0 L10,5 L0,10 z" className={`parrow-${k}`} />
                </marker>
              ))}
            </defs>
            {[
              { row: 0, label: 'Tvůrce' },
              { row: 1, label: 'Mocní' },
              { row: 2, label: 'Průvodci' },
              { row: 3, label: 'Duchové Západu' },
            ]
              .filter((r) => rowY.has(r.row))
              .map((r) => (
                <text key={r.row} x={8} y={rowY.get(r.row)! - 8} className="row-label">
                  {r.label}
                </text>
              ))}
            {edges.map(
              (e) =>
                e && (
                  <g key={e.key} className={`pedge pedge-${e.link.kind} ${sel?.kind === 'link' && sel.key === e.key ? 'is-selected' : ''}`}>
                    <path d={e.d} className="pedge-line" markerEnd={e.link.kind === 'kin' || e.link.kind === 'same' ? undefined : `url(#parrow-${e.link.kind})`} />
                    {e.link.kind === 'same' && (
                      <text x={e.mx} y={e.my + 5} textAnchor="middle" className="pedge-same-label">
                        =
                      </text>
                    )}
                    <path
                      d={e.d}
                      className="pedge-hit"
                      onPointerDown={(ev) => {
                        ev.stopPropagation();
                        setSel({ kind: 'link', key: e.key });
                      }}
                    >
                      <title>
                        {byId.get(e.link.from)?.name} {kindLabel(e.link.kind)} {byId.get(e.link.to)?.name}
                      </title>
                    </path>
                  </g>
                ),
            )}
            {draft.deities.map((d) => {
              const p = pos.get(d.id)!;
              const cls = [
                'pnode',
                `tier-${d.tier}`,
                `region-${d.region}`,
                selectedGod?.id === d.id ? 'is-selected' : '',
                connect?.from === d.id ? 'is-source' : '',
                related.size && !related.has(d.id) ? 'is-dim' : '',
              ].join(' ');
              return (
                <g
                  key={d.id}
                  className={cls}
                  transform={`translate(${p.x},${p.y})`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${d.name}, ${TIERS.find((t) => t.id === d.tier)!.label}`}
                  onPointerDown={(e) => onNodeDown(e, d)}
                  onPointerMove={onNodeMove}
                  onPointerUp={onNodeUp}
                  onPointerCancel={onNodeUp}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setSel({ kind: 'god', id: d.id })}
                >
                  <rect width={W} height={H} rx="8" />
                  <text x={W / 2} y="23" textAnchor="middle" className="pnode-name">
                    {d.name}
                  </text>
                  <text x={W / 2} y="40" textAnchor="middle" className="pnode-sub">
                    {shorten(d.domain || TIERS.find((t) => t.id === d.tier)!.label, 19)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <aside className="pantheon-panel panel">
          {selectedGod ? (
            <>
              <h3>{selectedGod.name || 'Bez jména'}</h3>
              <label>
                Jméno
                <input
                  value={selectedGod.name}
                  maxLength={NAME_MAX}
                  className={selectedGod.name.trim() ? '' : 'is-invalid'}
                  onChange={(e) => setDeity(selectedGod.id, { name: e.target.value })}
                />
              </label>
              <div className="row">
                <label className="grow">
                  Řád
                  <select value={selectedGod.tier} onChange={(e) => setDeity(selectedGod.id, { tier: e.target.value as Deity['tier'] })}>
                    {TIERS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grow">
                  Oblast
                  <select value={selectedGod.region} onChange={(e) => setDeity(selectedGod.id, { region: e.target.value as Deity['region'] })}>
                    {REGIONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Oblast působení
                <input value={selectedGod.domain} maxLength={TEXT_MAX} onChange={(e) => setDeity(selectedGod.id, { domain: e.target.value })} />
              </label>
              <label>
                Symbol a zvyk
                <input value={selectedGod.symbol} maxLength={TEXT_MAX} onChange={(e) => setDeity(selectedGod.id, { symbol: e.target.value })} />
              </label>
              <label>
                Dar hráči
                <input value={selectedGod.gift} maxLength={TEXT_MAX} onChange={(e) => setDeity(selectedGod.id, { gift: e.target.value })} />
              </label>
              <label>
                Poznámky
                <textarea rows={3} value={selectedGod.notes} maxLength={TEXT_MAX} onChange={(e) => setDeity(selectedGod.id, { notes: e.target.value })} />
              </label>

              <h4>Vazby</h4>
              {linksOf(selectedGod.id).length === 0 && <p className="help">Žádné. Použij „Propojit".</p>}
              <ul className="pantheon-links">
                {linksOf(selectedGod.id).map((l) => {
                  const other = byId.get(l.from === selectedGod.id ? l.to : l.from);
                  const outgoing = l.from === selectedGod.id;
                  return (
                    <li key={linkKey(l)}>
                      <button type="button" className="link" onClick={() => setSel({ kind: 'link', key: linkKey(l) })}>
                        {l.kind === 'same'
                          ? `= ${other?.name}`
                          : l.kind === 'kin'
                            ? `spřízněný: ${other?.name}`
                            : outgoing
                              ? `${kindLabel(l.kind)} → ${other?.name}`
                              : `${other?.name} ${kindLabel(l.kind)} → tohoto`}
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="row">
                {selectedGod.x !== undefined && (
                  <button type="button" className="btn btn-small" onClick={() => setDeity(selectedGod.id, { x: undefined, y: undefined })}>
                    Vrátit polohu
                  </button>
                )}
                <button type="button" className="btn btn-small btn-danger" onClick={() => removeDeity(selectedGod)}>
                  Smazat božstvo
                </button>
              </div>
            </>
          ) : selectedLink ? (
            <>
              <h3>Vazba</h3>
              <p>
                <strong>{byId.get(selectedLink.from)?.name}</strong> {kindLabel(selectedLink.kind)} <strong>{byId.get(selectedLink.to)?.name}</strong>
              </p>
              <label>
                Druh
                <select value={selectedLink.kind} onChange={(e) => patchLink(selectedLink, { ...selectedLink, kind: e.target.value as LinkKind })}>
                  {LINK_KINDS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label} ({k.help})
                    </option>
                  ))}
                </select>
              </label>
              <div className="row">
                {selectedLink.kind !== 'kin' && selectedLink.kind !== 'same' && (
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() => patchLink(selectedLink, { ...selectedLink, from: selectedLink.to, to: selectedLink.from })}
                  >
                    Obrátit směr
                  </button>
                )}
                <button type="button" className="btn btn-small btn-danger" onClick={() => removeLink(selectedLink)}>
                  Smazat vazbu
                </button>
              </div>
            </>
          ) : (
            <>
              <h3>Panteon</h3>
              <p className="help">
                {draft.deities.length} božstev, {draft.links.length} vazeb. Klikni na božstvo nebo na čáru mezi nimi.
              </p>
              <p className="help">
                Čára se šipkou jde od sluhy k pánovi (slouží) nebo od nepřítele k cíli (stojí proti). Spřízněné spojuje čára bez šipky.
              </p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
