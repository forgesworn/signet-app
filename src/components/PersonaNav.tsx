import { useEffect, useRef, useState } from 'react';
import type { CarouselRow } from '../types';
import { BrandMark } from './BrandMark';
import { useCarouselArrows } from './CarouselArrowContext';

export function personaIndices(rows: CarouselRow[]) {
  return rows.flatMap((row, index) => row.type === 'persona' || row.type === 'extra-persona' ? [index] : []);
}

export interface PersonaNavigation {
  position: number;
  count: number;
  disabled: boolean;
  family?: () => void;
}

function Stack() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
    <path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5" />
  </svg>;
}

export function PersonaNav({ position, count, disabled }: PersonaNavigation) {
  const arrows = useCarouselArrows();
  return <nav className="persona-nav" aria-label="Personas">
    <BrandMark variant="emblem" size={36} tone="on-dark" decorative />
    <BrandMark variant="wordmark" size={23} tone="on-dark" />
    <button type="button" className="persona-picker" disabled={disabled} onClick={arrows?.openSwitcher} aria-haspopup="dialog">
      <Stack /> Personas
      {count > 1 && <span className="persona-position">{position} / {count}</span>}
    </button>
  </nav>;
}

export function PersonaDeck({ position, count, disabled }: PersonaNavigation) {
  const arrows = useCarouselArrows();
  return <>
    <svg className="persona-waves" viewBox="0 0 360 280" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 22 }, (_, i) => <path key={i}
        d={`M-10 ${60 + 5*i} C60 ${20 + 7*i} 100 212 201 ${142 + 2*i} S310 ${5 + 8*i} 380 ${79 + 5*i}`} />)}
    </svg>
    {count > 1 && <span className="persona-count" aria-hidden="true"><Stack />{position} of {count}</span>}
    {count > 1 && <>
      <button type="button" disabled={disabled} className="deck-previous" aria-label="Previous persona" onClick={arrows?.left}>‹</button>
      <button type="button" disabled={disabled} className="deck-next" aria-label="Next persona" onClick={arrows?.right}>›</button>
      {count <= 12 && <div className="persona-dots" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => <i key={i} className={position === i + 1 ? 'current' : undefined} />)}
      </div>}
    </>}
  </>;
}

export function Handover({ rows, blur, close, enter }: {
  rows: CarouselRow[]; blur?: boolean; close(): void; enter(id: string): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [revealed, setRevealed] = useState(!blur);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog className="handover card" ref={dialog} onCancel={close} aria-labelledby="handover-title">
    <h2 id="handover-title">Hand over this phone</h2>
    <p>Child mode opens their identities and the tools you allow. You’ll need to unlock to return.</p>
    {!revealed ? <button className="btn btn-secondary" onClick={() => setRevealed(true)}>Reveal names</button>
      : rows.map(r => r.type === 'dependant' && <button key={r.dependant.id} className="btn btn-primary"
        onClick={() => enter(r.dependant.id)}>Hand to {r.dependant.displayName}</button>)}
    <button className="btn btn-secondary" onClick={close}>Cancel</button>
  </dialog>;
}
