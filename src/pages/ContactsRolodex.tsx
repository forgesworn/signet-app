import type { ContactIdentityList } from '../lib/contacts-v2-identity-lists';
import { useEffect, useState } from 'react';
import { contactDisplayName } from '../lib/contacts-v2-name';
import type { EffectiveContact } from '../types';
import { ContactAvatar } from '../components/ContactAvatar';
import { ContactTierChip } from '../components/ContactTierChip';
import { Icon } from '../components/Icon';
import { FollowsImportPanel } from '../components/FollowsImportPanel';
import type { FollowsImportOptions, FollowsImportOutcome } from '../lib/follows-import-flow';
import type { PictureRunResult } from '../lib/contact-pictures';
import { ContactPicturesConsent } from '../components/ContactPicturesConsent';
import { useContactPicture } from '../hooks/useContactPicture';
import type { FollowsImportState } from '../types';
import { useContactAvatar, seedContactAvatarPointer } from '../hooks/useContactAvatar';
import { fetchContactAvatarPointers } from '../lib/contact-avatar';
import {
  CONFIRMED_MARK_LABEL, IMPORT_FOLLOWING_LABEL, PICTURES_REFRESH_FAILED_COPY, PICTURES_RELAYS_UNREACHABLE_COPY, REFRESH_PICTURES_LABEL, REFRESHING_PICTURES_LABEL, picturesResultCopy, KEYLESS_MARKER, MANAGE_FAMILY_CONTACTS_LABEL, NEW_CONTACT_LABEL, RECOGNISE_PUBLIC_KEY_LABEL,
  ROLODEX_EMPTY_TEXT, ROLODEX_EMPTY_TITLE, ROLODEX_LOADING_COPY, ROLODEX_NO_MATCHES_TITLE,
  SEARCH_CONTACTS_LABEL, TIER_HINT, MORE_ACTIONS_LABEL, rolodexHeadingCopy,
} from '../lib/contacts-v2-copy';
import {
  arrangeContactsV2, CONTACT_FILTERS, filterLabel, isKeyless, primaryIdentityPubkey,
  type ContactsFilter,
} from '../lib/contacts-v2-list';
import { contactStatus } from '../components/contactStatus';
import type { ContactInviteService } from '../lib/contact-invite-service';
import { isContactConfirmed } from '../lib/contacts-v2-verification';

interface Props {
  inviteService?: ContactInviteService;
  inviteVersion?: number;
  pinnedForMeetup?: (peer: string) => boolean;
  onHandshake?: () => void;
  writeLabel?: string;
  initialSearch?: string;
  lists?: ContactIdentityList[];
  pendingLinks?: number;
  selectedList?: string;
  onSelectList?: (key: string) => void;
  /** The acting directory's effective contacts, straight from `useContactsV2`. */
  contacts: EffectiveContact[];
  loading: boolean;
  /** Current actor pubkey — decides "Blocked by you" wording downstream. */
  actorPubkey: string;
  /** Guardian display name for provenance copy, or null when unknown. */
  guardianName: string | null;
  /** Whose contacts these are when acting as a dependant; null for the owner. */
  subjectName: string | null;
  relayUrl: string;
  encryptionKey: string | null;
  onSelectContact: (contactId: string) => void;
  onNewContact: () => void;
  onInvites?: () => void;
  /** Recognise a public key (legacy ken flow) — unchanged in this phase. */
  onAddKen?: () => void;
  /**
   * "Import following" for the selected persona (owner scope only). The button
   * shows when the handlers or `followsDisabledReason` are present; with only a
   * reason the panel opens with Import disabled.
   */
  onImportFollows?: (opts: FollowsImportOptions) => Promise<FollowsImportOutcome>;
  /** Offer the picture download step on import (never on a paired-child install). */
  followsPicturesAvailable?: boolean;
  /**
   * "Refresh pictures": download contacts' kind-0 pictures that are new or
   * changed. Absent on a paired-child install. Only ever called after the
   * consent step, from a tap.
   */
  onRefreshPictures?: () => Promise<PictureRunResult>;
  onUnlinkFollows?: (contactIds: string[]) => Promise<number>;
  followsPersonaName?: string;
  followsLast?: FollowsImportState;
  followsDisabledReason?: string;
  /** Open the Import following panel on arrival (from the carousel card). */
  initialFollowsOpen?: boolean;
  /** Guardian-only cross-family table. Absent unless the scope allows it. */
  onManageFamily?: () => void;
}

const COMPACT_THRESHOLD = 8;

function RowAvatar({ pubkey, name, relayUrl, encryptionKey, directoryId, contactId }: {
  pubkey: string | null; name: string; relayUrl: string; encryptionKey: string | null;
  directoryId: string; contactId: string;
}) {
  const shared = useContactAvatar(pubkey ?? '', relayUrl, encryptionKey);
  const { url, badgeUrl } = useContactPicture({ encryptionKey, pubkey, directoryId, contactId, sharedUrl: pubkey ? shared : null });
  return (
    <div style={{ flexShrink: 0 }}>
      <ContactAvatar url={url} badgeUrl={badgeUrl} name={name} pubkey={pubkey ?? name} size={40} />
    </div>
  );
}

function ContactRow({ status, scoped, contact, guardianName, relayUrl, encryptionKey, onTap }: {
  status?: ReturnType<typeof contactStatus>; scoped: boolean;
  contact: EffectiveContact; guardianName: string | null;
  relayUrl: string; encryptionKey: string | null; onTap: () => void;
}) {
  const pubkey = primaryIdentityPubkey(contact);
  const shownName = contactDisplayName(contact);
  const label = !contact.blocked && pubkey && scoped ? status?.label ?? 'No check yet' : undefined;
  return (
    <button className="row row-button" onClick={onTap} aria-label={`Open ${shownName}`} aria-description={[contact.effectiveTier, contact.blocked ? 'Blocked' : isKeyless(contact) ? KEYLESS_MARKER : label].filter(Boolean).join(', ')}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
        <span className={status?.handshake ? 'met-ring' : undefined}>
          <RowAvatar pubkey={pubkey} name={shownName} relayUrl={relayUrl} encryptionKey={encryptionKey}
            directoryId={contact.directoryId} contactId={contact.contactId} />
        </span>
        <span className="row-main">
          <span className="row-label" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {shownName}{contact.appIntroductions?.some(i => i.status === 'pending') ? ' · Link needs review' : ''}
          </span>
          {label && <span className="row-sub">{label}</span>}
          {isKeyless(contact) && <span className="row-sub">{KEYLESS_MARKER}</span>}
        </span>
      </span>
      <span className="row-meta">
        {!contact.blocked && (scoped ? status?.confirmed : isContactConfirmed(contact)) && (
          <span style={{ display: 'inline-flex', color: 'var(--accent)', marginRight: 6 }}>
            <Icon name="checkCircle" size={16} title={CONFIRMED_MARK_LABEL} />
          </span>
        )}
        <ContactTierChip
          tier={contact.effectiveTier}
          source={contact.tierSource}
          guardianName={guardianName}
          blocked={contact.blocked}
          compact
        />
      </span>
      <span className="row-chevron" aria-hidden="true">&rsaquo;</span>
    </button>
  );
}

export function ContactsRolodex({ pinnedForMeetup, onHandshake, writeLabel, inviteService, inviteVersion, initialSearch = '', pendingLinks = 0, lists, selectedList, onSelectList,
  contacts, loading, guardianName, subjectName, relayUrl, encryptionKey,
  onSelectContact, onNewContact, onAddKen, onManageFamily, onInvites,
  onImportFollows, onUnlinkFollows, followsPersonaName, followsLast, followsDisabledReason, initialFollowsOpen = false,
  followsPicturesAvailable = false, onRefreshPictures,
}: Props) {
  const [picturesAsking, setPicturesAsking] = useState(false);
  const [picturesBusy, setPicturesBusy] = useState(false);
  const [picturesNote, setPicturesNote] = useState('');
  async function refreshPictures() {
    if (!onRefreshPictures) return;
    setPicturesAsking(false);
    setPicturesBusy(true);
    setPicturesNote('');
    try {
      const r = await onRefreshPictures();
      setPicturesNote(r.unreachable ? PICTURES_RELAYS_UNREACHABLE_COPY : picturesResultCopy(r.downloaded, r.failed));
    } catch {
      setPicturesNote(PICTURES_REFRESH_FAILED_COPY);
    } finally {
      setPicturesBusy(false);
    }
  }
  const [followsOpen, setFollowsOpen] = useState(initialFollowsOpen);
  const showFollows = !!((onImportFollows && onUnlinkFollows) || followsDisabledReason);
  // The occasional actions (import, picture refresh, recognise a key, family
  // table) sit behind one "More" button so the page ends with a single
  // primary action. Arriving with the follows panel requested opens it.
  const hasMore = showFollows || !!onRefreshPictures || !!onAddKen || !!onManageFamily;
  const [moreOpen, setMoreOpen] = useState(initialFollowsOpen);
  const [filter, setFilter] = useState<ContactsFilter>('all');
  const [query, setQuery] = useState(initialSearch);
  const [meetup, setMeetup] = useState(false);
  const [requests, setRequests] = useState(0);
  const owner = selectedList && selectedList !== 'all' ? selectedList : undefined;
  useEffect(() => {
    setRequests(0);
    if (!owner || !inviteService || !encryptionKey) return;
    let cancelled = false;
    void inviteService.read().then(({ arrivals }) => {
      if (!cancelled) setRequests(arrivals.filter(a => a.identityPubkey === owner && a.dismissedAt === undefined && a.channel !== 'exchange').length);
    }).catch(() => { /* The invites page handles read errors. */ });
    return () => { cancelled = true; };
  }, [owner, inviteService, inviteVersion, encryptionKey]);
  const [inviteFilter, setInviteFilter] = useState('');
  useEffect(() => { setInviteFilter(''); setMeetup(false); }, [selectedList, subjectName]);
  const inviteNames = [...new Set(contacts.flatMap(contact => (contact.origins ?? []).filter(origin => !selectedList || selectedList === 'all' || origin.ownerIdentityPubkey === selectedList).map(origin => origin.inviteName).filter((name): name is string => !!name)))].sort();

  const eligible = new Set<string>(), met = new Set<string>();
  const statuses = new Map(contacts.map(c => {
    const key = primaryIdentityPubkey(c);
    const status = !c.blocked && key ? contactStatus(c.checks, key, owner) : undefined;
    if (owner && key && key !== owner && !c.blocked && !c.archived && c.lifecycle === 'active') {
      eligible.add(key);
      if (status?.handshake) met.add(key);
    }
    return [c.contactId, status];
  }));
  const matches = contacts.filter(c => {
    const key = primaryIdentityPubkey(c);
    if (meetup && (!key || !eligible.has(key) || met.has(key) || c.blocked)) return false;
    return !owner || filter !== 'not-confirmed' || (!!key && !c.blocked && !statuses.get(c.contactId)?.confirmed);
  });
  const displayed = arrangeContactsV2(matches.filter(contact => !inviteFilter || contact.origins?.some(origin => origin.inviteName === inviteFilter && (!selectedList || selectedList === 'all' || origin.ownerIdentityPubkey === selectedList))), { filter: owner && filter === 'not-confirmed' ? 'all' : filter, query });

  const pinned = (contact: EffectiveContact) => !!pinnedForMeetup?.(primaryIdentityPubkey(contact) ?? '');
  if (meetup) displayed.sort((a, b) => Number(pinned(b)) - Number(pinned(a)));

  // Batch-fetch every visible contact's avatar pointer in ONE relay round-trip
  // and seed the module cache, so each row's useContactAvatar resolves from
  // cache instead of opening its own connection. Seeding null for misses too
  // prevents per-row refetch. `displayed` is recomputed each render, so the
  // effect depends on a stable joined-pubkey string, not the array identity.
  const pubkeyKey = displayed
    .map(primaryIdentityPubkey)
    .filter((pk): pk is string => !!pk)
    .join(',');
  useEffect(() => {
    const pubkeys = pubkeyKey ? pubkeyKey.split(',') : [];
    if (pubkeys.length === 0) return;
    let cancelled = false;
    void (async () => {
      const map = await fetchContactAvatarPointers(pubkeys, relayUrl);
      if (cancelled) return;
      for (const pk of pubkeys) seedContactAvatarPointer(pk, map.get(pk.toLowerCase()) ?? null);
    })();
    return () => { cancelled = true; };
  }, [pubkeyKey, relayUrl]);

  const compact = displayed.length > COMPACT_THRESHOLD;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto' }}>
      <div style={{ padding: '14px 16px 8px', flexShrink: 0 }}>
        {pendingLinks > 0 && <button className="btn btn-secondary btn-sm" onClick={() => onSelectList?.('all')}>
          Review app links ({pendingLinks}) — shown under All
        </button>}
        <div className="people-head">
          {lists && onSelectList && <label>Identity list
            <select className="input" aria-label="Identity list" value={selectedList} onChange={e => onSelectList(e.target.value)}>
              {lists.map(l => <option key={l.ownerIdentityPubkey} value={l.ownerIdentityPubkey}>{l.label}</option>)}
              <option value="all">All — including unassigned contacts</option>
            </select>
          </label>}
          <button className="btn btn-primary new-person" onClick={onNewContact} aria-label={NEW_CONTACT_LABEL}>+</button>
        </div>
        {selectedList === 'all' && <p className="field-hint">Ticks show verification across all identities. Choose an identity to see its own checks.</p>}
        {selectedList === 'all' && writeLabel && <p className="field-hint">New contacts and invites use {writeLabel}.</p>}
        <div className="people-search">
          <input
            type="search"
            className="input input-sm"
            placeholder={SEARCH_CONTACTS_LABEL}
            aria-label={SEARCH_CONTACTS_LABEL}
            value={query}
            onChange={e => setQuery(e.target.value)}
            maxLength={100}
          />
          {hasMore && (
            <button className="btn btn-secondary" aria-expanded={moreOpen} aria-label={MORE_ACTIONS_LABEL}
              onClick={() => setMoreOpen(o => !o)} style={{ width: 'auto', flexShrink: 0, padding: '12px 16px' }}>
              {moreOpen ? 'Less' : 'More'}
            </button>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {hasMore && moreOpen && showFollows && (
            <button className="btn btn-secondary" aria-expanded={followsOpen} onClick={() => setFollowsOpen(o => !o)}>
              {IMPORT_FOLLOWING_LABEL}
            </button>
          )}
          {moreOpen && showFollows && followsOpen && (
            <FollowsImportPanel
              variant="block"
              personaName={followsPersonaName || 'this persona'}
              last={followsLast}
              onImport={onImportFollows ?? (async () => ({ status: 'unreachable' }))}
              onUnlink={onUnlinkFollows ?? (async () => 0)}
              disabledReason={followsDisabledReason}
              picturesAvailable={followsPicturesAvailable}
            />
          )}
          {onRefreshPictures && (moreOpen || picturesBusy) && !picturesAsking && (
            <button className="btn btn-secondary" disabled={picturesBusy} onClick={() => { setPicturesNote(''); setPicturesAsking(true); }}>
              {picturesBusy ? REFRESHING_PICTURES_LABEL : REFRESH_PICTURES_LABEL}
            </button>
          )}
          {onRefreshPictures && picturesAsking && (
            <ContactPicturesConsent onAccept={() => { void refreshPictures(); }} onDecline={() => setPicturesAsking(false)} />
          )}
          {picturesNote && <p role="status" className="field-hint" style={{ margin: 0 }}>{picturesNote}</p>}
          {onAddKen && moreOpen && (
            <button className="btn btn-ghost" onClick={onAddKen}>{RECOGNISE_PUBLIC_KEY_LABEL}</button>
          )}
          {onManageFamily && moreOpen && (
            <button className="btn btn-ghost" onClick={onManageFamily}>
              {MANAGE_FAMILY_CONTACTS_LABEL}
            </button>
          )}
        </div>
        {inviteNames.length > 0 && <label>Private invite
          <select className="input" aria-label="Private invite" value={inviteFilter} onChange={event => setInviteFilter(event.target.value)}>
            <option value="">All invites</option>{inviteNames.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>}
        {subjectName && (
          <p className="field-hint" style={{ marginBottom: 8 }}>{rolodexHeadingCopy(subjectName)}</p>
        )}
        <div className="people-filters">
          {CONTACT_FILTERS.map(f => (
            <button
              key={f}
              onClick={() => { setMeetup(false); setFilter(f); }}
              aria-pressed={filter === f}
              style={{
                padding: '4px 12px', borderRadius: 20, border: '1px solid',
                borderColor: filter === f ? 'var(--accent)' : 'var(--border)',
                background: filter === f ? 'var(--accent)' : 'var(--bg-secondary)',
                color: filter === f ? 'var(--on-accent)' : 'var(--text-secondary)',
                fontSize: '0.8rem', fontWeight: filter === f ? 700 : 400, cursor: 'pointer',
              }}
            >
              {filterLabel(f)}
            </button>
          ))}
        </div>
        <p className="field-hint" style={{ margin: '0 0 8px' }}>{TIER_HINT}</p>
        <div className="people-actions">
          {onInvites && <button className="btn btn-secondary" onClick={onInvites}>Invites and requests{requests > 0 && ` (${requests})`}</button>}
          {eligible.size > 0 && <button className="btn btn-secondary" aria-pressed={meetup}
            onClick={() => { setMeetup(!meetup); setFilter('all'); setInviteFilter(''); setQuery(''); }}>
            <span>{meetup ? 'Show everyone' : 'Together now?'}</span>
            <small>{met.size}/{eligible.size} Handshakes</small>
          </button>}
        </div>
        {meetup && onHandshake && <button className="btn btn-primary" onClick={onHandshake}>Start Handshake</button>}
        {meetup && <p className="field-hint">Open Handshake on both phones. You’ll exchange with the phone you scan or tap.</p>}
      </div>

      <div style={{ flex: '1 0 auto', padding: '0 16px 16px' }}>
        {loading ? (
          <div className="empty-state" style={{ height: '100%', justifyContent: 'center' }}>
            <p className="empty-state-text">{ROLODEX_LOADING_COPY}</p>
          </div>
        ) : displayed.length === 0 ? (
          <div className="empty-state" style={{ height: '100%', justifyContent: 'center' }}>
            <div className="empty-state-icon"><Icon name="users" size={36} /></div>
            <h3 className="empty-state-title">
              {meetup && !query ? 'All caught up' : query || filter !== 'all' ? ROLODEX_NO_MATCHES_TITLE : ROLODEX_EMPTY_TITLE}
            </h3>
            {!meetup && !query && filter === 'all' && (
              <p className="empty-state-text">{ROLODEX_EMPTY_TEXT}</p>
            )}
          </div>
        ) : (
          <div style={{ paddingBottom: compact ? 0 : 8 }}>
            {meetup && displayed.some(pinned) && <p className="field-hint">
              Saved for this session · {displayed.filter(pinned).length} shown first
            </p>}
            {displayed.map(c => (
              <ContactRow
                key={c.contactId}
                status={statuses.get(c.contactId)}
                scoped={!!owner}
                contact={c}
                guardianName={guardianName}
                relayUrl={relayUrl}
                encryptionKey={encryptionKey}
                onTap={() => onSelectContact(c.contactId)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
