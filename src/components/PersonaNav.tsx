import { useEffect, useRef, useState } from 'react';
import type { CarouselRow } from '../types';
import { useCarouselArrows } from './CarouselArrowContext';

export function personaIndices(rows: CarouselRow[]) {
  return rows.flatMap((row, index) => row.type === 'persona' || row.type === 'extra-persona' ? [index] : []);
}

export function PersonaNav({ rows, row, family, disabled }: {
  rows: CarouselRow[]; row: number; family?: () => void; disabled: boolean;
}) {
  const arrows = useCarouselArrows();
  const personas = personaIndices(rows);
  const index = personas.indexOf(row);
  const multiple = personas.length > 1;
  return <nav className="persona-nav" aria-label="Personas">
    {multiple && <button disabled={disabled} aria-label="Previous persona" onClick={arrows?.left}>‹</button>}
    <button className="persona-picker" disabled={disabled} onClick={arrows?.openSwitcher} aria-haspopup="dialog">
      Personas {multiple && <small>{index + 1} / {personas.length}</small>} ⌄
    </button>
    {multiple && <button disabled={disabled} aria-label="Next persona" onClick={arrows?.right}>›</button>}
    {family && <button disabled={disabled} onClick={family} aria-haspopup="dialog">Hand over</button>}
  </nav>;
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
