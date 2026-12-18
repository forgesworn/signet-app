import { HandshakeIcon } from './HandshakeIcon';
import { Icon } from './Icon';
import { useRadioStatus } from '../hooks/useRadioStatus';
import { HANDSHAKE_COPY } from '../lib/contacts-v2-copy';
export function HandshakeButton({ onStart }: { onStart(): void }) {
  const radio = useRadioStatus();
  const describe = radio && [radio.nfc !== 'none' && `NFC ${radio.nfc}.`, radio.bluetooth !== 'none' && `Bluetooth ${radio.bluetooth === 'denied' ? 'not allowed' : radio.bluetooth}.`]
    .filter(Boolean).join(' ');
  return <button type="button" className="btn btn-secondary handshake-button" aria-description={describe || undefined}
    onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}
    onClick={e => { e.stopPropagation(); onStart(); }}>
    <HandshakeIcon />{HANDSHAKE_COPY.title}
    {radio && (radio.nfc !== 'none' || radio.bluetooth !== 'none') && <span className="handshake-radios">
      {radio.nfc !== 'none' && <Icon name="nfc" size={20} className={`handshake-radio${radio.nfc === 'on' ? '' : ' is-off'}`} />}
      {radio.bluetooth !== 'none' && <Icon name="bluetooth" size={16} className={`handshake-radio${radio.bluetooth === 'on' ? '' : ' is-off'}`} />}
    </span>}
  </button>;
}
