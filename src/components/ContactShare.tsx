import { useState } from 'react';
import type { ContactRecord } from '../types';
import { ContactShareFields } from './ContactShareFields';
import { contactVCard, defaultShareFields } from '../lib/contact-share-fields';
import { encodeNpub, hexToBytes, shortNpub } from '../lib/signet';
import { QRCode } from './QRCode';

export function ContactShare({ contact }: { contact: ContactRecord }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [fields, setFields] = useState(() => ({ ...defaultShareFields(contact), identities: [] as string[] }));
  const keys = contact.identities.filter(i => /^[a-f0-9]{64}$/i.test(i.pubkey));
  const npub = keys.some(i => i.pubkey === key) ? encodeNpub(hexToBytes(key)) : '';
  const preview = contactVCard(contact, fields);
  return <div className="card section">
    <h2>Share contact</h2>
    <p className="field-hint">Share only what this person is happy for you to pass on.</p>
    {keys.map(i => <button key={i.itemId} className="btn btn-secondary" aria-pressed={key === i.pubkey}
      onClick={() => { setOpen(false); setKey(key === i.pubkey ? '' : i.pubkey); }}>
      {key === i.pubkey ? 'Hide QR' : 'Show npub only'} · {shortNpub(i.pubkey)}
    </button>)}
    {npub && <div className="share-key"><QRCode data={npub} size={200} /><code>{npub}</code></div>}
    {!open ? <button className="btn btn-secondary" onClick={() => {
      setKey(''); setFields({ ...defaultShareFields(contact), identities: [] }); setOpen(true);
    }}>Choose fields to share</button>
      : <>
        <ContactShareFields basic contact={contact} value={fields} onChange={setFields} />
        <details><summary>Preview vCard</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{preview}</pre></details>
        {(fields.name || fields.identities.length > 0 || fields.methods.length > 0) &&
          <a className="btn btn-primary" download="contact.vcf" href={`data:text/vcard;charset=utf-8,${encodeURIComponent(preview)}`}>Download selected fields as vCard</a>}
        <button className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
      </>}
  </div>;
}
