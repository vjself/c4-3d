import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { CameraControls } from '@react-three/drei';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { linkCounts } from '../../core/checks';
import { ancestors, descendants, rollUp, type Edge } from '../../core/query';
import type { C4Element } from '../../core/types';
import type { Placed, SceneLayout } from '../../layout/layout';
import { useStore, visibleIds } from '../state/store';
import { LabelManager, labels } from './Labels';

export const COLORS: Record<string, string> = { person: '#f2b35e', system: '#3b82f6', container: '#38bdf8', component: '#7dd3c8', boundary: '#8892a6', external: '#8a94a8' };
export const colorOf = (e: C4Element) => e.external ? COLORS.external! : COLORS[e.kind]!;
const BG = '#0d1320';
const yOf = (depth: number, gap: number) => (useStore.getState().layout?.levels[depth] ?? 0) * gap;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const out: string[] = []; let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && ctx.measureText(`${line} ${word}`).width > width) { out.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  out.push(line);
  if (out.length > max) { out.length = max; out[max - 1] += '…'; }
  return out.map(l => { let s = l; while (ctx.measureText(s).width > width && s.length > 2) s = `${s.slice(0, -2).replace(/…$/, '')}…`; return s; });
}
function drawLabel(title: string, sub: string, accent: string) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d')!;
  const W = 540, bold = '600 50px system-ui, sans-serif', small = '34px system-ui, sans-serif';
  ctx.font = bold; const t = wrap(ctx, title, W - 40, 2), tw = t.map(l => ctx.measureText(l).width);
  ctx.font = small; const s = sub ? wrap(ctx, sub, W - 40, 1) : [], sw = s.map(l => ctx.measureText(l).width);
  c.width = Math.ceil(Math.max(...tw, ...sw, 60) + 40); c.height = t.length * 56 + s.length * 42 + 24;
  ctx.fillStyle = 'rgba(13,19,32,.86)'; ctx.beginPath(); ctx.roundRect(0, 0, c.width, c.height, 16); ctx.fill();
  ctx.fillStyle = accent; ctx.fillRect(16, c.height - 5, c.width - 32, 5);
  ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = '#f4f7fc'; ctx.font = bold;
  t.forEach((l, i) => ctx.fillText(l, c.width / 2, 10 + i * 56));
  ctx.fillStyle = '#aebbd0'; ctx.font = small;
  s.forEach((l, i) => ctx.fillText(l, c.width / 2, 12 + t.length * 56 + i * 42));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { tex, w: c.width / 82, h: c.height / 82 };
}
let labelCount = 0;
function Label({ title, sub, accent, position, opacity = 1, scale = 1, below = false, priority }: { priority: number; title: string; sub: string; accent: string; position: [number, number, number]; opacity?: number; scale?: number; below?: boolean }) {
  const l = useMemo(() => drawLabel(title, sub, accent), [title, sub, accent]);
  useEffect(() => () => l.tex.dispose(), [l]);
  const ref = useRef<THREE.Sprite>(null), key = useRef(0), invalidate = useThree(s => s.invalidate);
  useLayoutEffect(() => {
    const id = key.current ||= ++labelCount;
    labels.set(id, { sprite: ref.current!, w: l.w, h: l.h, priority, centered: below });
    ref.current!.userData.scale = scale; invalidate();
    return () => { labels.delete(id); };
  }, [l, priority, below, scale, invalidate]);
  return <sprite ref={ref} position={position} center={[0.5, below ? 0.5 : 0]} renderOrder={5} raycast={() => null}>
    <spriteMaterial map={l.tex} transparent opacity={opacity} depthWrite={false} depthTest={false} />
  </sprite>;
}

function Body({ e, p }: { e: C4Element; p: Placed }) {
  if (e.kind === 'person') return <capsuleGeometry args={[0.65, 0.9, 6, 16]} />;
  if (e.shape === 'db') return <cylinderGeometry args={[p.d * 0.6, p.d * 0.6, 1.8, 32]} />;
  if (e.shape === 'queue') return <cylinderGeometry args={[p.d * 0.3, p.d * 0.3, p.w, 24]} />;
  return <boxGeometry args={[p.w, p.h, p.d]} />;
}
const heightOf = (e: C4Element, p: Placed) => e.kind === 'person' ? 3.1 : e.shape === 'db' ? 1.8 : e.shape === 'queue' ? p.d * 0.6 : p.h;

const RANK = { person: 45, system: 50, boundary: 40, container: 40, component: 20 };
function Node({ e, p, y, inside, open, dim, active, links, lit, heat }: { links: number; lit: boolean; heat?: string; e: C4Element; p: Placed; y: number; inside: number; open: boolean; dim: boolean; active: boolean }) {
  const { select, toggle, hover } = useStore.getState();
  const color = heat ?? colorOf(e), h = heightOf(e, p), opacity = dim ? 0.12 : e.external ? 0.75 : 1;
  const edges = useMemo(() => {
    const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(p.w + 0.12, h + 0.12, p.d + 0.12));
    const line = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: '#d5dcea', dashSize: 0.3, gapSize: 0.2, transparent: true }));
    line.computeLineDistances(); line.raycast = () => {};
    return line;
  }, [p.w, p.d, h]);
  useEffect(() => () => { edges.geometry.dispose(); edges.material.dispose(); }, [edges]);
  edges.material.opacity = dim ? 0.1 : 0.8;
  const sub = [e.external ? `External ${e.kind}` : e.technology || e.kind, inside ? (open ? 'open' : `${inside} inside`) : '', heat ? `${links} link${links === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
  const mat = <meshStandardMaterial key={String(opacity)} color={color} transparent={opacity < 1} opacity={opacity} depthWrite={!dim} roughness={0.55} emissive={color} emissiveIntensity={active ? 0.6 : 0.12} />;
  return <group position={[p.x, y, p.z]}>
    <group
      onClick={ev => { ev.stopPropagation(); if (ev.delta < 5) select(e.id, false); }}
      onDoubleClick={ev => { ev.stopPropagation(); toggle(e.id); }}
      onPointerOver={ev => { ev.stopPropagation(); hover(e.id); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { hover(null); document.body.style.cursor = ''; }}>
      <mesh position={[0, e.kind === 'person' ? 1.1 : h / 2, 0]} rotation={e.shape === 'queue' ? [0, 0, Math.PI / 2] : [0, 0, 0]}><Body e={e} p={p} />{mat}</mesh>
      {e.kind === 'person' && <mesh position={[0, 2.6, 0]}><sphereGeometry args={[0.5, 20, 16]} />{mat}</mesh>}
    </group>
    {e.external && e.kind !== 'person' && e.shape === 'default' && <primitive object={edges} position={[0, h / 2, 0]} />}
    {active && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} raycast={() => null}><ringGeometry args={[Math.max(p.w, p.d) * 0.62, Math.max(p.w, p.d) * 0.68, 48]} /><meshBasicMaterial color="#ffffff" /></mesh>}
    <Label title={e.name} sub={sub} accent={color} position={[0, h + 0.25, 0]} opacity={dim ? 0.12 : 1} scale={active ? 1.15 : 1} priority={active ? 1000 : dim ? -100 : (lit ? 200 : 0) + RANK[e.kind] - (e.external ? 10 : 0) + Math.min(9, links / 3)} />
  </group>;
}

function Link({ edge, a, b, ha, hb, gap, dim, hot, label, caption }: { caption?: string; edge: Edge; a: Placed; b: Placed; ha: number; hb: number; gap: number; dim: boolean; hot: boolean; label: boolean }) {
  const cross = a.depth !== b.depth;
  const { geo, curve } = useMemo(() => {
    const A = new THREE.Vector3(a.x, yOf(a.depth, gap) + ha / 2, a.z), B = new THREE.Vector3(b.x, yOf(b.depth, gap) + hb / 2, b.z);
    const dir = B.clone().sub(A), len = dir.length() || 1, flat = new THREE.Vector3(dir.x, 0, dir.z);
    // Bow to one side so that A→B and B→A do not sit on top of each other.
    const side = flat.lengthSq() > 0.01 ? new THREE.Vector3(-flat.z, 0, flat.x).normalize().multiplyScalar(Math.min(1.6, len * 0.08)) : new THREE.Vector3();
    const mid = A.clone().add(B).multiplyScalar(0.5).add(side);
    if (!cross) mid.y += Math.min(4, len * 0.14);
    const trim = (p: Placed, h: number, to: THREE.Vector3, from: THREE.Vector3) => {
      const d = to.clone().sub(from), t = Math.min(p.w / 2 / Math.max(1e-4, Math.abs(d.x)), p.d / 2 / Math.max(1e-4, Math.abs(d.z)), h / 2 / Math.max(1e-4, Math.abs(d.y)));
      return from.clone().addScaledVector(d, Math.min(0.45, t + 0.1 / d.length()));
    };
    const s = trim(a, ha, mid, A), e = trim(b, hb, mid, B), curve = new THREE.QuadraticBezierCurve3(s, mid, e);
    return { curve, geo: new THREE.TubeGeometry(curve, 20, 0.055, 5) };
  }, [a, b, ha, hb, gap, cross]);
  useEffect(() => () => geo.dispose(), [geo]);
  const cone = (t: number) => {
    const back = t > 0.5 ? 1 : -1, tan = curve.getTangentAt(t).multiplyScalar(back);
    return { position: curve.getPointAt(t).addScaledVector(tan, -0.3), quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan) };
  };
  const color = hot ? '#ffe08a' : cross ? '#c084fc' : '#7f8ea8', opacity = dim ? 0.05 : hot ? 1 : 0.5;
  const mat = <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={hot} />;
  const text = caption ?? edge.rels[0]!.label;
  return <>
    <mesh geometry={geo} raycast={() => null}>{mat}</mesh>
    <mesh {...cone(1)} raycast={() => null}><coneGeometry args={[0.22, 0.6, 10]} />{mat}</mesh>
    {edge.bidirectional && <mesh {...cone(0)} raycast={() => null}><coneGeometry args={[0.22, 0.6, 10]} />{mat}</mesh>}
    {hot && !reduced() && <Particles curve={curve} />}
    {label && text && <Label below priority={150} title={!caption && edge.rels.length > 1 ? `${edge.rels.length} links` : text.length > 44 ? `${text.slice(0, 43)}…` : text} sub="" accent="#ffe08a" position={curve.getPointAt(0.55).toArray()} scale={0.62} />}
  </>;
}
function Particles({ curve }: { curve: THREE.Curve<THREE.Vector3> }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]), invalidate = useThree(s => s.invalidate);
  useFrame(({ clock }) => { refs.current.forEach((m, i) => m?.position.copy(curve.getPointAt((clock.elapsedTime * 0.35 + i / 2) % 1))); invalidate(); });
  return <>{[0, 1].map(i => <mesh key={i} ref={m => { refs.current[i] = m; }} raycast={() => null}><sphereGeometry args={[0.15, 8, 8]} /><meshBasicMaterial color="#ffffff" /></mesh>)}</>;
}

function PlateView({ plate, parent, name, color, gap, dim }: { plate: SceneLayout['plates'][number]; parent: Placed; name: string; color: string; gap: number; dim: boolean }) {
  const y = yOf(plate.depth, gap) - 0.15, top = yOf(parent.depth, gap);
  const shaft = useMemo(() => {
    const v: number[] = [], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    c.forEach(([i, j]) => v.push(parent.x + i * parent.w / 2, top, parent.z + j * parent.d / 2, plate.x + i * plate.w / 2, y, plate.z + j * plate.d / 2));
    c.forEach(([i, j], k) => { const n = c[(k + 1) % 4]!; v.push(plate.x + i * plate.w / 2, y, plate.z + j * plate.d / 2, plate.x + n[0] * plate.w / 2, y, plate.z + n[1] * plate.d / 2); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g;
  }, [plate, parent, y, top]);
  useEffect(() => () => shaft.dispose(), [shaft]);
  return <>
    <mesh position={[plate.x, y, plate.z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}><planeGeometry args={[plate.w, plate.d]} /><meshBasicMaterial color={color} transparent opacity={dim ? 0.04 : 0.1} side={THREE.DoubleSide} depthWrite={false} /></mesh>
    <lineSegments geometry={shaft} raycast={() => null}><lineBasicMaterial color={color} transparent opacity={dim ? 0.15 : 0.5} /></lineSegments>
    <Label priority={dim ? -50 : 60} title={`Inside ${name}`} sub="" accent={color} position={[plate.x, y + 0.3, plate.z + plate.d / 2]} scale={1.3} opacity={dim ? 0.3 : 0.9} />
  </>;
}

function World() {
  const s = useStore(useShallow(x => ({ ws: x.ws!, layout: x.layout!, expanded: x.expanded, selected: x.selected, hovered: x.hovered, filters: x.filters, trace: x.trace, gap: x.gap, allLinks: x.allLinks, story: x.story, heat: x.heat })));
  const { ws, layout } = s;
  const visible = useMemo(() => visibleIds(ws, s.expanded, s.filters), [ws, s.expanded, s.filters]);
  const edges = useMemo(() => {
    const d = s.filters.diagram ? ws.diagrams.find(x => x.id === s.filters.diagram) : undefined, keep = d && new Set(d.relationshipIds);
    return rollUp(keep ? { ...ws, relationships: ws.relationships.filter(r => keep.has(r.id)) } : ws, visible);
  }, [ws, visible, s.filters.diagram]);
  const degree = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of edges) for (const id of [e.from, e.to]) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [edges]);
  const focus = s.hovered && visible.has(s.hovered) ? s.hovered : s.selected && visible.has(s.selected) ? s.selected : null;
  const story = useMemo(() => {
    const d = s.story && ws.diagrams.find(x => x.id === s.story!.id), steps = d?.steps;
    if (!steps) return null;
    const edgeOf = (rid: string) => edges.find(e => e.rels.some(r => r.id === rid)), n = s.story!.step, cur = edgeOf(steps[n]!);
    const done = steps.slice(0, n).map(edgeOf).filter(x => !!x);
    const rel = ws.relationships.find(r => r.id === steps[n])!;
    return { cur, caption: `${n + 1}. ${rel.label}`, nodes: new Set([...done, ...(cur ? [cur] : [])].flatMap(e => [e.from, e.to])), calm: new Set(done.map(e => e.id)) };
  }, [s.story, ws, edges]);
  const heat = useMemo(() => {
    if (!s.heat) return null;
    const counts = linkCounts(ws), top = new Map<number, number>();
    for (const id of visible) { const d = layout.nodes.get(id)!.depth; top.set(d, Math.max(top.get(d) ?? 1, counts.get(id) ?? 0)); }
    const lo = new THREE.Color('#2b3a52'), mid = new THREE.Color('#f97316'), hi = new THREE.Color('#fde047');
    return new Map([...visible].map(id => {
      const t = Math.sqrt((counts.get(id) ?? 0) / top.get(layout.nodes.get(id)!.depth)!);
      return [id, { color: `#${(t < 0.6 ? lo.clone().lerp(mid, t / 0.6) : mid.clone().lerp(hi, (t - 0.6) / 0.4)).getHexString()}`, n: counts.get(id) ?? 0 }];
    }));
  }, [s.heat, ws, visible, layout]);
  const lit = useMemo(() => {
    if (story) return { nodes: story.nodes, edges: new Set(story.cur ? [story.cur.id] : []), calm: story.calm };
    if (s.trace) return { nodes: s.trace.result.nodes, edges: new Set(edges.filter(e => e.rels.some(r => s.trace!.result.rels.has(r.id))).map(e => e.id)) };
    if (!focus) return null;
    // An opened element shows its inside; hovering still shows its own links.
    if (focus === s.selected && focus !== s.hovered && s.expanded.has(focus)) {
      const inner = descendants(ws, focus);
      return { nodes: new Set([focus, ...inner]), edges: new Set<string>(), calm: new Set(edges.filter(e => inner.has(e.from) && inner.has(e.to)).map(e => e.id)) };
    }
    const hot = edges.filter(e => e.from === focus || e.to === focus);
    return { nodes: new Set([focus, ...hot.flatMap(e => [e.from, e.to])]), edges: new Set(hot.map(e => e.id)) };
  }, [edges, focus, s.trace, s.selected, s.hovered, s.expanded, ws, story]);
  const calm = lit && 'calm' in lit ? lit.calm : undefined;
  const showLabels = !!lit && !s.trace && lit.edges.size <= 10;
  return <>
    {layout.plates.filter(p => s.expanded.has(p.parentId) && visible.has(p.parentId)).map(p => {
      const e = ws.elements.get(p.parentId)!;
      return <PlateView key={p.parentId} plate={p} parent={layout.nodes.get(p.parentId)!} name={e.name} color={colorOf(e)} gap={s.gap} dim={!!lit && !lit.nodes.has(p.parentId)} />;
    })}
    {[...visible].map(id => {
      const e = ws.elements.get(id)!, p = layout.nodes.get(id)!;
      return <Node key={id} e={e} p={p} y={yOf(p.depth, s.gap)} inside={ws.children.get(id)?.length ?? 0} open={s.expanded.has(id)} lit={!!lit?.nodes.has(id)} links={heat?.get(id)?.n ?? degree.get(id) ?? 0} heat={heat?.get(id)?.color} dim={!!lit && !lit.nodes.has(id)} active={id === s.selected || id === focus} />;
    })}
    {edges.map(e => {
      const a = layout.nodes.get(e.from)!, b = layout.nodes.get(e.to)!, hot = !!lit?.edges.has(e.id);
      // Links between levels stay hidden until asked for; there are too many to read at once.
      if (!hot && (a.depth !== b.depth && !s.allLinks && !s.filters.diagram || lit && s.trace)) return null;
      return <Link key={e.id} edge={e} a={a} b={b} ha={heightOf(ws.elements.get(e.from)!, a)} hb={heightOf(ws.elements.get(e.to)!, b)} gap={s.gap} dim={!!lit && !hot && !calm?.has(e.id)} hot={hot} label={hot && showLabels} caption={story?.cur?.id === e.id ? story.caption : undefined} />;
    })}
  </>;
}

function Camera() {
  const ref = useRef<CameraControls>(null), focus = useStore(s => s.focus), layout = useStore(s => s.layout), size = useThree(x => x.size), last = useRef({ focus, layout, at: 0 });
  useEffect(() => {
    // Folding a panel must not move the camera; only refit for a resize that follows a real move.
    const l = last.current;
    if (l.focus !== focus || l.layout !== layout || !l.at) last.current = { focus, layout, at: performance.now() };
    else if (performance.now() - l.at > 600) return;
    const c = ref.current, { ws, expanded, filters, gap, flat, trace, story } = useStore.getState();
    if (!c || !layout || !ws) return;
    const box = new THREE.Box3(), add = (x: number, y: number, z: number, w: number, h: number, d: number) => {
      box.expandByPoint(new THREE.Vector3(x - w / 2, y, z - d / 2)); box.expandByPoint(new THREE.Vector3(x + w / 2, y + h, z + d / 2));
    };
    const node = (id: string) => { const p = layout.nodes.get(id); if (p) add(p.x, yOf(p.depth, gap), p.z, p.w, p.h + 2, p.d); };
    const plate = focus.id && expanded.has(focus.id) ? layout.plates.find(p => p.parentId === focus.id) : undefined;
    if (plate) add(plate.x, yOf(plate.depth, gap), plate.z, plate.w, 3, plate.d);
    else if (focus.id) { const p = layout.nodes.get(focus.id); if (p) add(p.x, yOf(p.depth, gap), p.z, 22, 5, 16); }
    else if (story) {
      const r = ws.relationships.find(x => x.id === ws.diagrams.find(d => d.id === story.id)?.steps?.[story.step]);
      const vis = visibleIds(ws, expanded, filters), rep = (id: string) => [id, ...ancestors(ws, id)].find(x => vis.has(x));
      for (const id of r ? [r.from, r.to] : []) { const v = rep(id); if (v) node(v); }
      if (!box.isEmpty()) box.expandByVector(new THREE.Vector3(6, 0, 5));
    }
    else { const vis = visibleIds(ws, expanded, filters); for (const id of vis) if (!trace || trace.result.nodes.has(id)) node(id); }
    if (box.isEmpty()) return;
    const move = !reduced(), center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const cam = c.camera as THREE.PerspectiveCamera, tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const polar = flat ? 0.001 : 0.85, az = flat ? 0 : focus.id ? 0.15 : 0.22;
    // Move back just far enough that every corner fits.
    const out = new THREE.Vector3().setFromSphericalCoords(1, polar, az), right = new THREE.Vector3(0, 1, 0).cross(out).normalize(), up = out.clone().cross(right);
    let dist = 6;
    for (let i = 0; i < 8; i++) {
      const v = new THREE.Vector3((i & 1 ? 0.5 : -0.5) * size.x, (i & 2 ? 0.5 : -0.5) * size.y, (i & 4 ? 0.5 : -0.5) * size.z);
      dist = Math.max(dist, v.dot(out) + Math.max(Math.abs(v.dot(right)) / (tan * cam.aspect), Math.abs(v.dot(up)) / tan) * 1.15);
    }
    const pos = out.multiplyScalar(dist).add(center);
    void c.setLookAt(pos.x, pos.y, pos.z, center.x, center.y, center.z, move);
  }, [focus, layout, size.width, size.height]);
  useEffect(() => {
    // Keyboard camera: arrows or WASD move over the floor, Shift+arrows or Q/E turn, +/- zoom, F fits.
    // Holding Shift makes a left-drag move instead of turn, for trackpads without an easy right-drag.
    const action = (c: CameraControls) => (c.constructor as unknown as { ACTION: Record<'ROTATE' | 'TRUCK', CameraControls['mouseButtons']['left']> }).ACTION;
    const down = (e: KeyboardEvent) => {
      const c = ref.current;
      if (!c || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === 'Shift') { c.mouseButtons.left = action(c).TRUCK; return; }
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, smooth = !reduced();
      const turn = 0.12 * Math.PI, step = Math.max(2, c.distance * 0.12);
      const pan = (right: number, fwd: number) => {
        const a = c.azimuthAngle, t = c.getTarget(new THREE.Vector3(), true);
        void c.moveTo(t.x + step * (right * Math.cos(a) - fwd * Math.sin(a)), t.y, t.z + step * (-right * Math.sin(a) - fwd * Math.cos(a)), smooth);
      };
      const moves: Record<string, () => void> = e.shiftKey ? {
        ArrowLeft: () => void c.rotate(turn, 0, smooth), ArrowRight: () => void c.rotate(-turn, 0, smooth),
        ArrowUp: () => void c.rotate(0, -turn / 2, smooth), ArrowDown: () => void c.rotate(0, turn / 2, smooth),
      } : {
        ArrowLeft: () => pan(-1, 0), a: () => pan(-1, 0), ArrowRight: () => pan(1, 0), d: () => pan(1, 0),
        ArrowUp: () => pan(0, 1), w: () => pan(0, 1), ArrowDown: () => pan(0, -1), s: () => pan(0, -1),
        q: () => void c.rotate(turn, 0, smooth), e: () => void c.rotate(-turn, 0, smooth),
        '+': () => void c.dolly(c.distance * 0.25, smooth), '=': () => void c.dolly(c.distance * 0.25, smooth), '-': () => void c.dolly(-c.distance * 0.33, smooth),
        f: () => useStore.getState().frameAll(),
      };
      const m = moves[k];
      if (m) { e.preventDefault(); m(); }
    };
    const up = (e: KeyboardEvent) => { const c = ref.current; if (c && (e.key === 'Shift' || e.type === 'blur')) c.mouseButtons.left = action(c).ROTATE; };
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', up as unknown as EventListener);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', up as unknown as EventListener); };
  }, []);
  const flat = useStore(s => s.flat);
  return <CameraControls ref={ref} makeDefault minDistance={4} maxDistance={600} maxPolarAngle={flat ? 0.001 : Math.PI * 0.49} smoothTime={0.3} />;
}

export function Scene() {
  return <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 45, near: 0.5, far: 2000, position: [30, 40, 60] }} onPointerMissed={e => { if (e.type === 'click' && !moved) useStore.getState().select(null); }} onPointerDown={e => { down = [e.clientX, e.clientY]; }} onPointerUp={e => { moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5; }} aria-label="3D architecture view. The outline on the left lists the same items.">
    <color attach="background" args={[BG]} />
    <ambientLight intensity={1.1} /><directionalLight position={[30, 60, 40]} intensity={1.8} />
    <World /><Camera /><LabelManager />
  </Canvas>;
}
let down: [number, number] = [0, 0], moved = false;
