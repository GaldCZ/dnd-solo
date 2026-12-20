import { choiceTargets, unreachableScenes } from '../engine/game';
import type { Story } from '../engine/types';

const W = 180;
const H = 54;
const COL = 250;
const ROW = 78;
const PAD = 24;

interface Props {
  story: Story;
  selected: string;
  problems: Set<string>;
  onSelect: (id: string) => void;
}

/** Mapa větvení: sloupce podle vzdálenosti od úvodní scény. */
export function StoryMap({ story, selected, problems, onSelect }: Props) {
  const depth = new Map<string, number>([[story.start, 0]]);
  const queue = [story.start];
  while (queue.length) {
    const id = queue.shift()!;
    for (const c of story.scenes[id]?.choices ?? []) {
      for (const t of choiceTargets(c)) {
        if (t.goto in story.scenes && !depth.has(t.goto)) {
          depth.set(t.goto, depth.get(id)! + 1);
          queue.push(t.goto);
        }
      }
    }
  }
  const maxDepth = Math.max(0, ...depth.values());
  const ids = Object.keys(story.scenes);
  for (const id of ids) if (!depth.has(id)) depth.set(id, maxDepth + 1);

  const columns = new Map<number, string[]>();
  for (const id of ids) {
    const d = depth.get(id)!;
    columns.set(d, [...(columns.get(d) ?? []), id]);
  }
  const pos = new Map<string, { x: number; y: number }>();
  for (const [d, col] of columns) col.forEach((id, i) => pos.set(id, { x: PAD + d * COL, y: PAD + i * ROW }));
  const width = PAD * 2 + (Math.max(...columns.keys()) + 1) * COL - (COL - W);
  const height = PAD * 2 + Math.max(...[...columns.values()].map((c) => c.length)) * ROW - (ROW - H);

  const edges: { from: string; to: string; kind: string; key: string }[] = [];
  for (const id of ids) {
    (story.scenes[id].choices ?? []).forEach((c, i) =>
      choiceTargets(c).forEach((t) => {
        if (pos.has(t.goto)) edges.push({ from: id, to: t.goto, kind: t.kind, key: `${id}-${i}-${t.kind}` });
      }),
    );
  }

  return (
    <div className="map-wrap">
      <p className="map-legend">
        <span className="lg lg-goto">přechod</span>
        <span className="lg lg-success">úspěch hodu</span>
        <span className="lg lg-failure">neúspěch hodu</span>
        <span className="lg-node-novideo">scéna bez videa</span>
        {unreachableScenes(story).length > 0 && <span className="muted">Poslední sloupec: scény, kam nic nevede, a scéna smrti.</span>}
      </p>
      <div className="map-scroll">
        <svg width={width} height={height} className="story-map" role="img" aria-label="Mapa větvení příběhu">
          <defs>
            {['goto', 'success', 'failure'].map((k) => (
              <marker key={k} id={`arrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0,0 L10,5 L0,10 z" className={`arrow-${k}`} />
              </marker>
            ))}
          </defs>
          {edges.map((e) => {
            const a = pos.get(e.from)!;
            const b = pos.get(e.to)!;
            const forward = b.x > a.x;
            const x1 = a.x + W;
            const y1 = a.y + H / 2;
            const x2 = forward ? b.x : b.x + W / 2;
            const y2 = forward ? b.y + H / 2 : b.y + H;
            const d = forward
              ? `M${x1},${y1} C${x1 + 60},${y1} ${x2 - 60},${y2} ${x2},${y2}`
              : `M${x1},${y1} C${x1 + 70},${y1 + 10} ${x2 + 40},${y2 + 70} ${x2},${y2 + 2}`;
            return <path key={e.key} d={d} className={`edge edge-${e.kind}`} markerEnd={`url(#arrow-${e.kind})`} />;
          })}
          {ids.map((id) => {
            const p = pos.get(id)!;
            const s = story.scenes[id];
            const cls = [
              'node',
              s.ending ? `node-${s.ending}` : '',
              id === selected ? 'is-selected' : '',
              problems.has(id) ? 'has-problem' : '',
              s.video ? '' : 'no-video',
            ].join(' ');
            return (
              <g
                key={id}
                className={cls}
                transform={`translate(${p.x},${p.y})`}
                tabIndex={0}
                role="button"
                aria-label={`Scéna ${s.title || id}`}
                onClick={() => onSelect(id)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(id)}
              >
                <rect width={W} height={H} rx="6" />
                <text x="12" y="22" className="node-title">
                  {(s.title || id).slice(0, 22)}
                </text>
                <text x="12" y="40" className="node-id">
                  {id === story.start ? `start · ${id}` : id}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
