/**
 * "Rooms other people host" on a Keep: let someone host within limits, see how
 * much they use, stop them, and block a key. Shown from a Keep's page.
 *
 * Hidden unless the build turns it on (`KEEP_HOSTS_SHOWN`): no Keep understands
 * these messages yet. Until a Keep answers, every row says so.
 */
import { useState } from 'react';
import { CHILD_CANNOT_HOST, type HostChange } from '../lib/keep-service';
import type { HostLimits } from '../lib/keep-host-wire';
import {
  hostNeedsAttention, hostPhase, isLiveHost, pendingText, shownBlocks, shownHosts, storageText, type StoredHost,
} from '../lib/keep-hosts';
import type { HostCandidate, KeepChild } from '../lib/keep-personas';
import type { StoredKeep } from '../lib/keep-store';
import { KEEP_HOST_GRACE_S } from '../lib/keep-wire';
import { shortNpub } from '../lib/nostr-follows';
import { parsePubkeyInput } from '../lib/pubkey-input';

const muted = { fontSize: '0.8rem', color: 'var(--text-muted)' } as const;
const smallBtn = { fontSize: '0.8rem', padding: '6px 12px', width: 'auto', flexShrink: 0 } as const;
const heading = { fontWeight: 600, fontSize: '0.95rem', overflowWrap: 'anywhere' } as const;

const DAY = 86400;
const GB = 2 ** 30;
const ROOMS = [1, 2, 3, 5, 10, 20];
const GUESTS = [5, 10, 20, 50, 100];
const STORAGE = [0, GB, 5 * GB, 10 * GB, 50 * GB];
const DAYS = [30, 90, 180, 365];
const DEFAULTS: HostLimits = { rooms: 2, guests: 10, storage: GB };

const day = (at: number) => new Date(at * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const withValue = (options: number[], value: number) => (options.includes(value) ? options : [...options, value].sort((a, b) => a - b));

function Choice({ label, value, options, text, onChange, disabled }: {
  label: string; value: number; options: number[]; text: (n: number) => string; onChange: (n: number) => void; disabled: boolean;
}) {
  return (
    <label style={{ display: 'block', fontSize: '0.9rem', marginBottom: 10 }}>
      {label}
      <select className="input" value={String(value)} disabled={disabled} onChange={e => onChange(Number(e.target.value))}
        style={{ display: 'block', width: '100%', marginTop: 4 }}>
        {withValue(options, value).map(n => <option key={n} value={String(n)}>{text(n)}</option>)}
      </select>
    </label>
  );
}

/** Limits for someone new, or for someone who already hosts (who can also keep their end date). */
function LimitsForm({ name, start, currentEnd, busy, action, onSubmit, onCancel }: {
  name: string; start: HostLimits; currentEnd?: number; busy: boolean; action: string;
  onSubmit: (limits: HostLimits, expiration: number) => void; onCancel: () => void;
}) {
  const [limits, setLimits] = useState(start);
  // 0 keeps the end date there is.
  const [days, setDays] = useState(currentEnd ? 0 : 90);
  const set = (part: Partial<HostLimits>) => setLimits(l => ({ ...l, ...part }));
  return (
    <div data-testid="host-limits" style={{ marginTop: 12 }}>
      <Choice label="Rooms open at once" value={limits.rooms} options={ROOMS} text={String} disabled={busy} onChange={rooms => set({ rooms })} />
      <Choice label="Guests in each room" value={limits.guests} options={GUESTS} text={String} disabled={busy} onChange={guests => set({ guests })} />
      <Choice label="Space for files, all rooms together" value={limits.storage} options={STORAGE} disabled={busy}
        text={n => (n === 0 ? 'No files' : storageText(n))} onChange={storage => set({ storage })} />
      <Choice label="Until" value={days} options={currentEnd ? [0, ...DAYS] : DAYS} disabled={busy}
        text={n => (n === 0 ? `Keep the current date, ${day(currentEnd!)}` : `${n} days from now`)} onChange={setDays} />
      <p style={{ ...muted, margin: '0 0 10px' }}>
        {name} decides who comes into their rooms. Their guests can’t use anything else on your Keep and can’t host. You see how many
        guests there are, not who they are.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn btn-primary" disabled={busy} style={{ width: 'auto' }}
          onClick={() => onSubmit(limits, days === 0 ? currentEnd! : Math.floor(Date.now() / 1000) + days * DAY)}>{action}</button>
        <button className="btn btn-secondary" disabled={busy} style={{ width: 'auto' }} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function endText(h: StoredHost, now: number): string {
  const phase = hostPhase(h, now);
  if (phase === 'revoked') return 'No longer allowed to host';
  if (phase === 'grace') return `Ended ${day(h.expiration)}. Their rooms close on ${day(h.expiration + KEEP_HOST_GRACE_S)} unless you extend it.`;
  if (phase === 'ended') return `Ended ${day(h.expiration)}`;
  return hostNeedsAttention(h, now) ? `Ends soon, on ${day(h.expiration)}` : `Until ${day(h.expiration)}`;
}

function Usage({ host, now }: { host: StoredHost; now: number }) {
  const { report } = host;
  if (!report) return <div style={muted} data-testid="host-usage">The Keep hasn’t said yet how many rooms or guests there are.</div>;
  const hours = Math.floor(Math.max(0, now - report.at) / 3600);
  const when = hours < 1 ? 'in the last hour' : hours < 48 ? `${count(hours, 'hour')} ago` : `on ${day(report.at)}`;
  const guests = report.rooms.reduce((n, r) => n + r.guests, 0);
  const storage = report.rooms.reduce((n, r) => n + r.storage, 0);
  return (
    <div data-testid="host-usage">
      {(report.state === 'ended' || report.state === 'revoked') && <div style={muted}>The Keep says this permission is over.</div>}
      <div style={muted}>
        {report.rooms.length === 0 ? 'No rooms open' : `${count(report.rooms.length, 'room')}, ${count(guests, 'guest')}, ${storageText(storage)}`}. The Keep said so {when}.
      </div>
      {report.rooms.length > 1 && report.rooms.map((r, i) => (
        <div key={r.id} style={muted}>Room {i + 1}: {count(r.guests, 'guest')}, {storageText(r.storage)}</div>
      ))}
    </div>
  );
}

function HostRow({ host, now, busy, onChange }: {
  host: StoredHost; now: number; busy: boolean; onChange: (c: HostChange, name: string) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<'limits' | 'stop' | null>(null);
  const waiting = pendingText(host, now);
  const live = isLiveHost(host, now);
  const over = hostPhase(host, now) === 'ended';
  return (
    <div data-testid="host-row" style={{ padding: '12px 0', borderTop: '1px solid var(--border)' }}>
      <div style={heading}>{host.label}</div>
      <div style={muted}>{shortNpub(host.host)}</div>
      <div role={hostNeedsAttention(host, now) ? 'alert' : undefined} style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 500 }}>{endText(host, now)}</div>
      {waiting && !over && <div style={muted} data-testid="host-waiting">{waiting}</div>}
      {live && (
        <>
          <div style={muted}>
            Up to {count(host.limits.rooms, 'room')}, {count(host.limits.guests, 'guest')} in each, {host.limits.storage === 0 ? 'no files' : `${storageText(host.limits.storage)} of files`}
          </div>
          <Usage host={host} now={now} />
        </>
      )}
      {mode === 'limits' && live ? (
        <LimitsForm name={host.label} start={host.limits} currentEnd={host.expiration > now ? host.expiration : undefined} busy={busy} action="Save"
          onCancel={() => setMode(null)}
          onSubmit={(limits, expiration) => { void onChange({ kind: 'change', grant: host.grant, limits, expiration }, host.label).then(ok => { if (ok) setMode(null); }); }} />
      ) : mode === 'stop' && live ? (
        <div style={{ marginTop: 8 }}>
          <p style={{ fontSize: '0.85rem', margin: '0 0 8px' }}>
            Stop {host.label} hosting? This asks the Keep to close their rooms and remove every guest straight away.
          </p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button className="btn btn-ghost" disabled={busy} style={{ ...smallBtn, color: '#fff', background: 'var(--danger-fill)' }}
              onClick={() => { void onChange({ kind: 'revoke', grant: host.grant }, host.label); }}>Stop hosting</button>
            <button className="btn btn-ghost" disabled={busy} style={smallBtn} onClick={() => setMode(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {live && <button className="btn btn-ghost" disabled={busy} style={smallBtn} onClick={() => setMode('limits')}>Change limits</button>}
          {live && <button className="btn btn-ghost" disabled={busy} style={{ ...smallBtn, color: 'var(--danger)' }} onClick={() => setMode('stop')}>Stop hosting</button>}
          {waiting && !over && <button className="btn btn-ghost" disabled={busy} style={smallBtn} onClick={() => { void onChange({ kind: 'retry', grant: host.grant }, host.label); }}>Send again</button>}
          {over && <button className="btn btn-ghost" disabled={busy} style={smallBtn} onClick={() => { void onChange({ kind: 'forget', grant: host.grant }, host.label); }}>Remove from list</button>}
        </div>
      )}
    </div>
  );
}

export function KeepHosts({ keep, now, busy, candidates, linkedChildren, onChange }: {
  keep: StoredKeep; now: number; busy: boolean;
  /** Who can be chosen; null when the contacts are not available in this view. */
  candidates: HostCandidate[] | null;
  /** The children this account looks after; null until they have been read, when nobody can be chosen. */
  linkedChildren: KeepChild[] | null;
  /** Resolves true when the change was saved. */
  onChange: (change: HostChange, name: string) => Promise<boolean>;
}) {
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<HostCandidate | null>(null);
  const [blockText, setBlockText] = useState('');
  const [blockError, setBlockError] = useState('');
  const hosts = shownHosts(keep, now);
  const blocks = shownBlocks(keep);
  const hosting = new Set(hosts.filter(h => isLiveHost(h, now)).map(h => h.host));
  const adults = (candidates ?? []).filter(c => !c.child);
  // Children are listed too, so a parent looking for one sees why not, whether or not they are a contact.
  const childNames = [...new Set([...(linkedChildren ?? []).map(c => c.name), ...(candidates ?? []).filter(c => c.child).map(c => c.name)])];

  const block = async () => {
    const parsed = parsePubkeyInput(blockText);
    if ('error' in parsed) { setBlockError(parsed.error); return; }
    setBlockError('');
    if (await onChange({ kind: 'block', key: parsed.hex, blocked: true }, shortNpub(parsed.hex))) setBlockText('');
  };

  return (
    <section aria-labelledby="keep-hosts" style={{ marginTop: 16 }}>
      <h3 id="keep-hosts" className="section-title" style={{ margin: '0 0 8px' }}>Rooms other people host</h3>
      <div className="card" style={{ padding: 16 }}>
        <p style={{ ...muted, margin: '0 0 10px' }}>Let someone open rooms on this Keep for their own friends.</p>
        {chosen ? (
          <div>
            <div style={heading}>Let {chosen.name} host rooms</div>
            <div style={muted}>{shortNpub(chosen.persona)}</div>
            <LimitsForm name={chosen.name} start={DEFAULTS} busy={busy} action="Let them host" onCancel={() => setChosen(null)}
              onSubmit={(limits, expiration) => {
                void onChange({ kind: 'add', host: chosen.persona, label: chosen.name, limits, expiration }, chosen.name).then(ok => { if (ok) { setChosen(null); setPicking(false); } });
              }} />
          </div>
        ) : (
          <button className="btn btn-primary" disabled={busy} style={{ width: 'auto' }} onClick={() => setPicking(p => !p)}>Let someone host</button>
        )}
        {picking && !chosen && (
          <div data-testid="host-picker" style={{ marginTop: 12 }}>
            {candidates === null || linkedChildren === null ? (
              <p style={muted}>Your contacts aren’t ready here. Open My Signet from your own card and try again.</p>
            ) : (
              <>
                {adults.length === 0 && <p style={muted}>No Kin or Kith on this persona’s contacts yet.</p>}
                {adults.map(c => (
                  <button key={c.contactId} className="row-button" data-testid="host-option" disabled={busy || hosting.has(c.persona)} onClick={() => setChosen(c)}
                    style={{ width: '100%', textAlign: 'left', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                    <span style={{ fontWeight: 600 }}>{c.name}</span>
                    <span style={{ ...muted, marginLeft: 8 }}>{hosting.has(c.persona) ? 'Already hosting' : c.tier === 'kin' ? 'Kin' : 'Kith'}</span>
                  </button>
                ))}
                {childNames.map(name => (
                  <div key={name} data-testid="host-child" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                    <span style={{ fontWeight: 600 }}>{name}</span>
                    <span style={{ ...muted, display: 'block' }}>{CHILD_CANNOT_HOST} You can host a room for them instead.</span>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          {hosts.length === 0 && <p style={{ ...muted, margin: 0 }}>Nobody else hosts here.</p>}
          {hosts.map(h => <HostRow key={h.grant} host={h} now={now} busy={busy} onChange={onChange} />)}
        </div>
      </div>

      <div className="card" style={{ padding: 16, marginTop: 12 }}>
        <div style={heading}>Blocked keys</div>
        <p style={{ ...muted, margin: '2px 0 10px' }}>
          Keeps one key out of this whole Keep. It blocks only that exact key: someone can come back with a new one, and guests often use a
          separate key for each room. To clear out a host’s guests, stop the host.
        </p>
        <label style={{ display: 'block', fontSize: '0.9rem' }}>
          Public key to block
          <input className="input" value={blockText} placeholder="npub1…" autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={busy}
            onChange={e => { setBlockText(e.target.value); setBlockError(''); }} style={{ display: 'block', width: '100%', margin: '4px 0 8px' }} />
        </label>
        {blockError && <p role="alert" style={{ fontSize: '0.85rem', color: 'var(--danger)', margin: '0 0 8px' }}>{blockError}</p>}
        <button className="btn btn-secondary" disabled={busy || !blockText.trim()} style={{ width: 'auto' }} onClick={() => { void block(); }}>Block</button>
        {blocks.map(b => {
          const waiting = pendingText(b, now);
          return (
            <div key={b.key} data-testid="block-row" style={{ padding: '12px 0 0' }}>
              <div style={heading}>{b.label ?? shortNpub(b.key)}</div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{b.blocked ? 'Blocked' : 'Unblocked'}</div>
              {waiting && <div style={muted}>{waiting}</div>}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                <button className="btn btn-ghost" disabled={busy} style={smallBtn}
                  onClick={() => { void onChange({ kind: 'block', key: b.key, blocked: !b.blocked }, shortNpub(b.key)); }}>{b.blocked ? 'Unblock' : 'Block again'}</button>
                {waiting && <button className="btn btn-ghost" disabled={busy} style={smallBtn} onClick={() => { void onChange({ kind: 'retry-block', key: b.key }, shortNpub(b.key)); }}>Send again</button>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
