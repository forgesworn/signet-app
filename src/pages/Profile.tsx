import { useState } from 'react';
import type { SignetIdentity } from '../types';
import type { CachedBadge } from '../lib/badge-fetch';
import { TierBadge } from '../components/TierBadge';

interface Props {
  identity: SignetIdentity;
  onUpdateName: (name: string) => Promise<void>;
  onUpdatePhoto: () => void;
  ownBadge: CachedBadge | null;
  knownPlaceCount: number;
  /** Show the home carousel on its Where you're known column. */
  onNavigateKnownPlaces: () => void;
  onNavigateBadgeEmbed: () => void;
  /** Navigate to the Professional gateway page. Omit to hide the section (e.g. the paired-child surface). */
  onGoToProfessional?: () => void;
  /** Save an updated Professional persona display name and re-publish kind-0. */
  /** May reject (e.g. the current profile could not be checked); the message is shown under the field. */
  onSaveProName?: (name: string) => void | Promise<void>;
  /** The row edits the real-identity name, so it is offered only once that identity is set up. */
  realIdentityActive: boolean;
  /** Open the real-identity setup. Absent when it cannot be set up here. */
  onSetUpRealIdentity?: () => void;
  /** Set on a child's own phone: the name is shown plain, with this line, and cannot be edited. */
  nameManagedNote?: string;
}

export function Profile({
  identity,
  onUpdateName,
  onUpdatePhoto,
  ownBadge,
  knownPlaceCount,
  onNavigateKnownPlaces,
  onNavigateBadgeEmbed,
  onGoToProfessional,
  onSaveProName,
  realIdentityActive,
  onSetUpRealIdentity,
  nameManagedNote,
}: Props) {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(identity.naturalPerson.displayName);
  const [busy, setBusy] = useState(false);
  const [proNameError, setProNameError] = useState<string | null>(null);

  // null follows the stored name until the person types.
  const [proNameDraft, setProNameDraft] = useState<string | null>(null);
  const [proNameBusy, setProNameBusy] = useState(false);
  const storedProName = identity.professionalPersona?.displayName ?? '';
  const proName = (proNameDraft ?? storedProName).trim();
  // After a failure the same name may need sending again.
  const canSaveProName = !proNameBusy && proName !== '' && (proName !== storedProName || proNameError !== null);

  const tierLocked = (ownBadge?.tier ?? 0) >= 3;
  const handleSaveProName = async () => {
    if (!canSaveProName) return;
    setProNameError(null);
    setProNameBusy(true);
    try {
      await onSaveProName?.(proName);
    } catch (err) {
      setProNameError(err instanceof Error && err.message ? err.message : 'Could not save the name. Try again.');
    } finally {
      setProNameBusy(false);
    }
  };

  const handleSaveName = async () => {
    if (!nameDraft.trim() || nameDraft === identity.naturalPerson.displayName) {
      setEditingName(false);
      return;
    }
    setBusy(true);
    try {
      await onUpdateName(nameDraft.trim());
      setEditingName(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fade-in" role="main">
      <div className="card section">
        <div className="section-title">Display</div>

        <div className="row">
          <span>{nameManagedNote ? 'Name' : realIdentityActive ? 'Real identity name' : 'Real identity'}</span>
          {nameManagedNote ? (
            <span className="row-meta">{identity.naturalPerson.displayName}</span>
          ) : !realIdentityActive ? (
            onSetUpRealIdentity
              ? <button className="btn btn-ghost btn-sm" onClick={onSetUpRealIdentity}>Not set up ›</button>
              : <span className="row-meta">Not set up</span>
          ) : tierLocked ? (
            <span className="row-meta">{identity.naturalPerson.displayName} (locked)</span>
          ) : editingName ? (
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                className="input input-sm"
                value={nameDraft}
                onChange={e => setNameDraft(e.target.value)}
                maxLength={100}
                autoFocus
                disabled={busy}
              />
              <button className="btn btn-ghost btn-sm" onClick={handleSaveName} disabled={busy}>Save</button>
            </div>
          ) : (
            <button className="btn btn-ghost btn-sm" onClick={() => { setNameDraft(identity.naturalPerson.displayName); setEditingName(true); }}>
              {identity.naturalPerson.displayName} ›
            </button>
          )}
        </div>
        {nameManagedNote && <p className="row-sub" role="note" style={{ margin: '0 0 8px' }}>{nameManagedNote}</p>}
        {!nameManagedNote && <p className="row-sub" style={{ margin: '0 0 8px' }}>Change persona names in Settings, Personas.</p>}

        <div className="row">
          <span>Verification photo</span>
          <button className="btn btn-ghost btn-sm" onClick={onUpdatePhoto}>
            {identity.photoHash ? 'Change ›' : 'Set ›'}
          </button>
        </div>

        <div className="row">
          <span>Badge tier</span>
          <span className="row-meta">{ownBadge ? <TierBadge tier={ownBadge.tier} /> : '—'}</span>
        </div>
      </div>

      <div className="card section">
        <div className="section-title">Sites</div>
        <button className="row row-button" onClick={onNavigateKnownPlaces} style={{ width: '100%' }}>
          <span>Where you're known</span>
          <span className="row-meta">{knownPlaceCount} ›</span>
        </button>
        <button className="row row-button" onClick={onNavigateBadgeEmbed} style={{ width: '100%' }}>
          <span>Get your badge embed</span>
          <span className="row-meta">›</span>
        </button>
      </div>

      {onGoToProfessional && (
        <div className="card section">
          <div className="section-title">Professional</div>
          <button className="row row-button" onClick={onGoToProfessional} style={{ width: '100%' }}>
            <span>Professional</span>
            <span className="row-meta">›</span>
          </button>
          {identity.professionalPersona && (
            <div className="row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
              <label htmlFor="pro-name" className="text-sm text-zinc-500 dark:text-zinc-400" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Professional name</label>
              <div style={{ display: 'flex', gap: 6, width: '100%' }}>
                <input
                  id="pro-name"
                  type="text"
                  value={proNameDraft ?? storedProName}
                  onChange={(e) => setProNameDraft(e.target.value)}
                  maxLength={100}
                  disabled={proNameBusy}
                  className="input input-sm"
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { void handleSaveProName(); }} disabled={!canSaveProName}>
                  {proNameBusy ? 'Publishing…' : 'Publish name'}
                </button>
              </div>
              <p className="field-hint">Anyone can see this name once you publish it.</p>
              {proNameError && <p role="alert" className="field-hint" style={{ color: 'var(--danger)' }}>{proNameError}</p>}
            </div>
          )}
        </div>
      )}

    </div>
  );
}
