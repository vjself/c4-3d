import { useEffect } from 'react';
import { useStore } from '../state/store';

/** Plays a C4Dynamic diagram one step at a time. */
export function Story() {
  const story = useStore(s => s.story), playing = useStore(s => s.playing), ws = useStore(s => s.ws)!, { toStep, stopStory, set } = useStore.getState();
  const d = story && ws.diagrams.find(x => x.id === story.id);
  useEffect(() => {
    if (!playing || !story) return;
    const t = setTimeout(() => toStep(story.step + 1), 2600);
    return () => clearTimeout(t);
  }, [playing, story, toStep]);
  if (!story || !d?.steps) return null;
  const n = story.step, last = d.steps.length - 1, r = ws.relationships.find(x => x.id === d.steps![n])!;
  const name = (id: string) => ws.elements.get(id)!.name;
  return <div className="panel story" role="region" aria-label="Story">
    <div className="story-head"><b>{d.title}</b><small>Step {n + 1} of {last + 1}</small><button aria-label="Close story" title="Close" onClick={stopStory}>×</button></div>
    <p aria-live="polite"><b>{name(r.from)} → {name(r.to)}</b><br />{r.label}{r.technology && <em> · {r.technology}</em>}</p>
    <div className="actions">
      <button aria-label="Previous step" disabled={n === 0} onClick={() => toStep(n - 1)}>◀</button>
      <button className="primary" onClick={() => n === last ? (toStep(0), set({ playing: true })) : set({ playing: !playing })}>{playing ? 'Pause' : n === last ? 'Play again' : 'Play'}</button>
      <button aria-label="Next step" disabled={n === last} onClick={() => toStep(n + 1)}>▶</button>
    </div>
  </div>;
}
