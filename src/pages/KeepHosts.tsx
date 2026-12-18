/**
 * "Keep sharing" on a Keep: let someone host rooms within limits, see how many
 * rooms and guests they have, close a room and stop them. Shown from the page
 * of a Keep paired with its room node.
 *
 * Hidden unless the build turns it on (`KEEP_HOSTS_SHOWN`). Until the Keep has
 * confirmed a change, its row says so.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CHILD_CANNOT_HOST, type HostChange } from '../lib/keep-service';
import type { HostLimits } from '../lib/keep-host-wire';
import {
  HOST_STUCK_TEXT, confirmedText, hostEnd, hostStuck, hostNeedsAttention, hostPhase, isLiveHost, isOverHost, openRooms, pendingText, shownHosts, type StoredHost,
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
const ROOMS = [1, 2, 3, 5, 10, 20];
const GUESTS = [5, 10, 20, 50, 100];
const DAYS = [30, 90, 180, 365];
const DEFAULTS: HostLimits = { rooms: 2, guests: 10 };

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

const CLEAR_OF_BAR = 'calc(var(--app-bottom-bar) + 16px)';

/**
 * The buttons of a form or question that has just opened. It can open low on the page, where they would lie under the
 * fixed bottom bar and a tap would land on the bar, so the page moves just enough to show them.
 */
function OpenedButtons({ gap, children }: { gap: number; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { row.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); }, []);
  return <div ref={row} style={{ display: 'flex', gap, flexWrap: 'wrap', scrollMarginBottom: CLEAR_OF_BAR }}>{children}</div>;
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
      <Choice label="Until" value={days} options={currentEnd ? [0, ...DAYS] : DAYS} disabled={busy}
        text={n => (n === 0 ? `Keep the current date, ${day(currentEnd!)}` : `${n} days from now`)} onChange={setDays} />
      <p style={{ ...muted, margin: '0 0 10px' }}>
        {name} decides who comes into their rooms. Their guests can’t use anything else on your Keep and can’t host. You see how many
        guests there are, not who they are. Rooms here can’t hold files yet.
      </p>
      <OpenedButtons gap={8}>
        <button className="btn btn-primary" disabled={busy} style={{ width: 'auto' }}
          onClick={() => onSubmit(limits, days === 0 ? currentEnd! : Math.floor(Date.now() / 1000) + days * DAY)}>{action}</button>
        <button className="btn btn-secondary" disabled={busy} style={{ width: 'auto' }} onClick={onCancel}>Cancel</button>
      </OpenedButtons>
    </div>
  );
}

function endText(h: StoredHost, now: number): string {
  const phase = hostPhase(h, now);
  if (phase === 'revoked') return 'Stopped hosting';
  if (h.fromKeep) {
    if (phase === 'grace') return 'The Keep says this has run out. Their rooms close soon unless you set new limits.';
    if (phase === 'ended') return 'The Keep says this is over.';
    return 'The Keep says they can host. This was set up on another phone, or before this one paired, so its limits and end date aren’t known here.';
  }
  const end = hostEnd(h) ?? h.expiration;
  // The Keep has a later end date than this phone set: it was changed on another phone.
  const elsewhere = end > h.expiration ? ' The Keep has this later date from another phone.' : '';
  if (phase === 'grace') return `Ended ${day(end)}. Their rooms close on ${day(end + KEEP_HOST_GRACE_S)} unless you extend it.${elsewhere}`;
  if (phase === 'ended') return `Ended ${day(end)}`;
  return `${hostNeedsAttention(h, now) ? `Ends soon, on ${day(end)}` : `Until ${day(end)}`}${elsewhere ? `.${elsewhere}` : ''}`;
}

type Room = ReturnType<typeof openRooms>[number];

/** One room, as a number and counts: the owner isn't told its name or who is in it. */
function RoomRow({ room, title, hostName, busy, onClose }: {
  room: Room; title: string; hostName: string; busy: boolean; onClose: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const waiting = room.closing && pendingText(room.closing);
  return (
    <div data-testid="host-room" style={{ padding: '6px 0' }}>
      <div style={muted}>{title}: {count(room.guests, 'guest')}</div>
      {waiting && <div style={muted} data-testid="room-waiting">Closing this room. {waiting}</div>}
      {asking ? (
        <div style={{ marginTop: 4 }}>
          <p style={{ fontSize: '0.85rem', margin: '0 0 8px' }}>
            Close {title}? Everyone is shut out and it can’t be opened again. Its messages are not kept on people’s phones. {hostName} can still open another.
          </p>
          <OpenedButtons gap={6}>
            <button className="btn btn-ghost" disabled={busy} style={{ ...smallBtn, color: '#fff', background: 'var(--danger-fill)' }}
              onClick={() => { setAsking(false); onClose(); }}>Close {title}</button>
            <button className="btn btn-ghost" disabled={busy} style={smallBtn} onClick={() => setAsking(false)}>Cancel</button>
          </OpenedButtons>
        </div>
      ) : (
        <button className="btn btn-ghost" disabled={busy} style={{ ...smallBtn, marginTop: 4, ...(waiting ? {} : { color: 'var(--danger)' }) }}
          aria-label={waiting ? `Ask again to close ${title}` : `Close this room: ${title}`}
          onClick={() => { if (waiting) onClose(); else setAsking(true); }}>{waiting ? 'Try again' : 'Close this room'}</button>
      )}
    </div>
  );
}

function Usage({ host, now, busy, onClose }: { host: StoredHost; now: number; busy: boolean; onClose: (room: string) => void }) {
  const { report } = host;
  if (!report) return <div style={muted} data-testid="host-usage">The Keep hasn’t said yet how many rooms or guests there are.</div>;
  const hours = Math.floor(Math.max(0, now - report.at) / 3600);
  const when = hours < 1 ? 'in the last hour' : hours < 48 ? `${count(hours, 'hour')} ago` : `on ${day(report.at)}`;
  const rooms = openRooms(host);
  const guests = rooms.reduce((n, r) => n + r.guests, 0);
  return (
    <div data-testid="host-usage">
      {(report.state === 'ended' || report.state === 'revoked') && <div style={muted}>The Keep says this permission is over.</div>}
      <div style={muted}>
        {rooms.length === 0 ? 'No rooms open' : `${count(rooms.length, 'room')}, ${count(guests, 'guest')}`}. The Keep said so {when}.
      </div>
      {rooms.map(r => (
        <RoomRow key={r.id} room={r} title={`Room ${r.number}`} hostName={host.label} busy={busy} onClose={() => onClose(r.id)} />
      ))}
    </div>
  );
}

function HostRow({ host, now, busy, onChange }: {
  host: StoredHost; now: number; busy: boolean; onChange: (c: HostChange, name: string) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<'limits' | 'stop' | null>(null);
  const stuck = hostStuck(host);
  const waiting = stuck ? HOST_STUCK_TEXT : pendingText(host);
  const live = isLiveHost(host, now);
  const over = isOverHost(host, now);
  return (
    <div data-testid="host-row" style={{ padding: '12px 0', borderTop: '1px solid var(--border)' }}>
      <div style={heading}>{host.label}</div>
      {host.label !== shortNpub(host.host) && <div style={muted}>{shortNpub(host.host)}</div>}
      <div role={hostNeedsAttention(host, now) ? 'alert' : undefined} style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 500 }}>{endText(host, now)}</div>
      {host.revoked && host.disagreedAt !== undefined && (
        <div role={host.confirmed ? undefined : 'alert'} data-testid="host-disagreed" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {host.confirmed
            ? 'The Keep still had them hosting after you stopped them here. It has now confirmed they’ve stopped.'
            : stuck ? 'The Keep still has them hosting, although this phone stopped them, and it can’t be asked again from this phone.'
            : 'The Keep still has them hosting, although this phone stopped them, so it is being asked again.'}
        </div>
      )}
      {!host.revoked && host.disagreedAt !== undefined && (
        <div role={host.confirmed ? undefined : 'alert'} data-testid="host-disagreed" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {host.confirmed
            ? 'The Keep had gone back to older limits or an older end date than you set. It now has yours again.'
            : 'The Keep has gone back to older limits or an older end date than you set here, so yours are being sent again.'}
        </div>
      )}
      {host.editSuperseded && live && (
        <div role="alert" style={muted}>Another phone changed this permission. Your edit wasn’t saved. Check the Keep’s current limits below before editing again.</div>
      )}
      {waiting && !over && <div style={muted} role={stuck ? 'alert' : undefined} data-testid="host-waiting">{waiting}</div>}
      {!waiting && (live || host.revoked) && <div style={muted} data-testid="host-confirmed">{confirmedText(host, now)}</div>}
      {live && (
        <>
          {!host.fromKeep && <div style={muted}>Up to {count(host.limits.rooms, 'room')}, {count(host.limits.guests, 'guest')} in each</div>}
          <Usage host={host} now={now} busy={busy} onClose={room => { void onChange({ kind: 'close-room', grant: host.grant, room }, host.label); }} />
        </>
      )}
      {mode === 'limits' && live ? (
        <LimitsForm key={host.rev} name={host.label} start={host.fromKeep ? DEFAULTS : host.limits} currentEnd={!host.fromKeep && (hostEnd(host) ?? 0) > now ? hostEnd(host) : undefined} busy={busy} action="Save"
          onCancel={() => setMode(null)}
          onSubmit={(limits, expiration) => { void onChange({ kind: 'change', grant: host.grant, limits, expiration }, host.label).then(ok => { if (ok) setMode(null); }); }} />
      ) : mode === 'stop' && live ? (
        <div style={{ marginTop: 8 }}>
          <p style={{ fontSize: '0.85rem', margin: '0 0 8px' }}>
            Stop {host.label} hosting? This asks the Keep to close their rooms and shut every guest out straight away. Their rooms’ messages are not kept on people’s phones.
          </p>
          <OpenedButtons gap={6}>
            <button className="btn btn-ghost" disabled={busy} style={{ ...smallBtn, color: '#fff', background: 'var(--danger-fill)' }}
              onClick={() => { void onChange({ kind: 'revoke', grant: host.grant }, host.label); }}>Stop hosting</button>
            <button className="btn btn-ghost" disabled={busy} style={smallBtn} onClick={() => setMode(null)}>Cancel</button>
          </OpenedButtons>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {live && <button className="btn btn-ghost" disabled={busy} style={smallBtn} onClick={() => setMode('limits')}>{host.fromKeep ? 'Set new limits' : 'Change limits'}</button>}
          {live && <button className="btn btn-ghost" disabled={busy} style={{ ...smallBtn, color: 'var(--danger)' }} onClick={() => setMode('stop')}>Stop hosting</button>}
          {host.refused && !over && !stuck && <button className="btn btn-ghost" disabled={busy} style={smallBtn} onClick={() => { void onChange({ kind: 'retry', grant: host.grant }, host.label); }}>Try again</button>}
          {over && <button className="btn btn-ghost" disabled={busy} style={smallBtn} onClick={() => { void onChange({ kind: 'forget', grant: host.grant }, host.label); }}>Remove from list</button>}
        </div>
      )}
    </div>
  );
}

export function KeepHosts({ keep, now, busy, candidates, linkedChildren, onChange, nameOf = shortNpub }: {
  keep: StoredKeep; now: number; busy: boolean;
  /** What to call a host this phone has no name for (one taken in from the Keep's report). */
  nameOf?: (persona: string) => string;
  /** Who can be chosen; null when the contacts are not available in this view. */
  candidates: HostCandidate[] | null;
  /** The children this account looks after; null until they have been read, when nobody can be chosen. */
  linkedChildren: KeepChild[] | null;
  /** Resolves true when the change was saved. */
  onChange: (change: HostChange, name: string) => Promise<boolean>;
}) {
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<HostCandidate | null>(null);
  const [keyText, setKeyText] = useState('');
  const [keyError, setKeyError] = useState('');
  // Opened from low on the page, the picker can lie under the fixed bottom bar. A list too long for the screen is
  // shown from its top instead, below the page header. It grows once the children have been read, so that counts as opening too.
  const picker = useRef<HTMLDivElement>(null);
  const ready = candidates !== null && linkedChildren !== null;
  const pickerOpen = picking && !chosen;
  useEffect(() => { if (pickerOpen) picker.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); }, [pickerOpen, ready]);
  const hosts = shownHosts(keep, now).map(h => (h.label ? h : { ...h, label: nameOf(h.host) }));
  const hosting = new Set(hosts.filter(h => isLiveHost(h, now)).map(h => h.host));
  const adults = (candidates ?? []).filter(c => !c.child);
  // Children are listed too, so a parent looking for one sees why not, whether or not they are a contact.
  const childNames = [...new Set([...(linkedChildren ?? []).map(c => c.name), ...(candidates ?? []).filter(c => c.child).map(c => c.name)])];

  // Someone who is not a contact yet can be chosen by their key.
  const chooseByKey = () => {
    const parsed = parsePubkeyInput(keyText);
    if ('error' in parsed) { setKeyError(parsed.error); return; }
    setKeyError('');
    setKeyText('');
    setChosen({ contactId: `key:${parsed.hex}`, persona: parsed.hex, name: shortNpub(parsed.hex), tier: 'kith', child: false });
  };

  return (
    <section aria-labelledby="keep-hosts" style={{ marginTop: 16 }}>
      <h3 id="keep-hosts" className="section-title" style={{ margin: '0 0 8px' }}>Keep sharing</h3>
      <div className="card" style={{ padding: 16 }}>
        <p style={{ ...muted, margin: '0 0 10px' }}>Let someone open rooms on this Keep for their own friends.</p>
        {chosen ? (
          <div>
            <div style={heading}>Let {chosen.name} host rooms</div>
            {chosen.name !== shortNpub(chosen.persona) && <div style={muted}>{shortNpub(chosen.persona)}</div>}
            <LimitsForm name={chosen.name} start={DEFAULTS} busy={busy} action="Let them host" onCancel={() => setChosen(null)}
              onSubmit={(limits, expiration) => {
                void onChange({ kind: 'add', host: chosen.persona, label: chosen.name, limits, expiration }, chosen.name).then(ok => { if (ok) { setChosen(null); setPicking(false); } });
              }} />
          </div>
        ) : (
          <button className="btn btn-primary" disabled={busy} style={{ width: 'auto' }} onClick={() => setPicking(p => !p)}>Let someone host</button>
        )}
        {pickerOpen && (
          <div ref={picker} data-testid="host-picker" style={{ marginTop: 12, scrollMarginTop: 'calc(env(safe-area-inset-top, 0px) + 72px)', scrollMarginBottom: CLEAR_OF_BAR }}>
            {!ready ? (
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
            {linkedChildren !== null && (
              <div style={{ marginTop: 10 }}>
                <label style={{ display: 'block', fontSize: '0.9rem' }}>
                  Or their public key
                  <input className="input" value={keyText} placeholder="npub1…" autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={busy}
                    onChange={e => { setKeyText(e.target.value); setKeyError(''); }} style={{ display: 'block', width: '100%', margin: '4px 0 8px' }} />
                </label>
                {keyError && <p role="alert" style={{ fontSize: '0.85rem', color: 'var(--danger)', margin: '0 0 8px' }}>{keyError}</p>}
                <button className="btn btn-secondary" disabled={busy || !keyText.trim()} style={{ width: 'auto' }} onClick={chooseByKey}>Use this key</button>
              </div>
            )}
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          {!hosts.some(h => isLiveHost(h, now)) && <p style={{ ...muted, margin: 0 }}>Nobody else hosts here.</p>}
          {hosts.map(h => <HostRow key={h.grant} host={h} now={now} busy={busy} onChange={onChange} />)}
        </div>
      </div>
    </section>
  );
}
