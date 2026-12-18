import { BrandMark } from './BrandMark';
import { Portrait } from './Portrait';

/** The same compact signature as the Home card, in the current theme. */
export function BrandHeader() {
  return <div className="brand-signature">
    <BrandMark variant="emblem" size={44} decorative />
    <BrandMark variant="wordmark" size={29} />
  </div>;
}

/** Examples only. No identity material is needed before the account exists. */
export function PersonaIllustration({ initial }: { initial?: string }) {
  return <div className="persona-art" aria-hidden="true">
    <svg viewBox="0 0 340 200" className="persona-art-lines" fill="none" stroke="currentColor">
      <g strokeWidth=".8">
        <ellipse cx="170" cy="100" rx="162" ry="61" transform="rotate(-12 170 100)" opacity=".42" />
        <ellipse cx="170" cy="100" rx="162" ry="61" transform="rotate(12 170 100)" opacity=".23" />
      </g>
      <g fill="currentColor" stroke="none">
        <path d="M68 15q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11M292 136q1 9 9 10-8 1-9 10-1-9-9-10 8-1 9-10" />
        <circle cx="274" cy="33" r="3"/><circle cx="32" cy="132" r="2.5"/>
      </g>
    </svg>
    <div className="sample-card sample-left"><Portrait seed="Clover" initial="" /></div>
    <div className="sample-card sample-right"><Portrait seed="Owl" initial="" /></div>
    <div className="sample-card sample-front"><Portrait seed="Robin" initial={initial ?? ''} /></div>
  </div>;
}
