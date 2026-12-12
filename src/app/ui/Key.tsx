import { COLORS } from '../scene/Scene';
import { useStore } from '../state/store';

const Shape = ({ kind, color }: { kind: string; color: string }) => <svg width="26" height="20" viewBox="0 0 26 20" aria-hidden="true" fill={color}>
  {kind === 'person' ? <><circle cx="13" cy="4.5" r="3.5" /><rect x="8.5" y="8.5" width="9" height="11" rx="4.5" /></>
    : kind === 'db' ? <><path d="M5 5v10c0 5 16 5 16 0V5z" /><ellipse cx="13" cy="5" rx="8" ry="3" stroke="#121a29" /></>
    : kind === 'queue' ? <><path d="M5 5h15c5 0 5 11 0 11H5z" /><ellipse cx="5" cy="10.5" rx="3" ry="5.5" stroke="#121a29" /></>
    : kind === 'external' ? <rect x="2" y="4" width="22" height="12" opacity=".75" stroke="#fff" strokeDasharray="3 2" />
    : kind === 'plate' ? <path d="M6 3h14l5 14H1z" opacity=".35" stroke={color} />
    : kind === 'ring' ? <ellipse cx="13" cy="10" rx="11" ry="7" fill="none" stroke={color} strokeWidth="2.5" />
    : kind === 'link' ? <><path d="M1 10h17" stroke={color} strokeWidth="2.5" /><path d="M17 5l8 5-8 5z" /></>
    : <rect x={kind === 'component' ? 6 : kind === 'container' ? 4 : 1} y="4" width={kind === 'component' ? 14 : kind === 'container' ? 18 : 24} height="12" rx="1" />}
</svg>;

const MOVES: [string, string][] = [
  ['Drag · Q E · Shift+← →', 'Turn'],
  ['Shift+↑ ↓', 'Tilt'],
  ['Right-drag · Shift+drag · ← → ↑ ↓ · WASD', 'Move'],
  ['Scroll · pinch · + −', 'Zoom'],
  ['F', 'Fit everything'],
];

/** Explains only what appears in the loaded files. */
export function Key() {
  const ws = useStore(s => s.ws)!, heat = useStore(s => s.heat), all = [...ws.elements.values()];
  const rows: [string, string, string][] = [];
  const add = (show: boolean, kind: string, color: string, text: string) => { if (show) rows.push([kind, color, text]); };
  const own = (k: string) => all.some(e => e.kind === k && !e.external);
  // While boxes are colored by links, the colors of each kind no longer apply.
  const kind = (k: string) => heat ? '#8a94a8' : COLORS[k]!;
  add(all.some(e => e.kind === 'person'), 'person', kind('person'), 'Person');
  add(own('system'), 'system', kind('system'), 'System');
  add(own('container'), 'container', kind('container'), 'Container: an app or service');
  add(own('component'), 'component', kind('component'), 'Component: a part of an app');
  add(all.some(e => e.shape === 'db'), 'db', COLORS.container!, 'Database');
  add(all.some(e => e.shape === 'queue'), 'queue', COLORS.container!, 'Queue');
  add(all.some(e => e.external), 'external', COLORS.external!, 'External: run by someone else');
  add(ws.children.size > 1, 'plate', COLORS.container!, 'Floor: what is inside a box');
  add(true, 'link', '#7f8ea8', 'Link on one level');
  add(ws.children.size > 1, 'link', '#c084fc', 'Link between levels');
  add(true, 'link', '#ffe08a', 'Link you are looking at');
  add(true, 'ring', '#ffffff', 'Selected or pointed at');
  if (heat) rows.unshift(['heat', '', 'Colors show links: dark = few, yellow = the most on that level']);
  return <div className="panel key" role="region" aria-label="Key"><ul>{rows.map(([k, c, t]) => <li key={t}>{k === 'heat' ? <span className="ramp" /> : <Shape kind={k} color={c} />}{t}</li>)}</ul>
    <dl className="moves" aria-label="Camera controls">{MOVES.map(([k, t]) => <div key={t}><dt>{k}</dt><dd>{t}</dd></div>)}</dl></div>;
}
