/** Local decoration only. No image lookup and no key embedded in the artwork. */
export function Portrait({ seed, initial }: { seed: string; initial: string }) {
  let hash = 0;
  for (const c of seed) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  const skin = ['#f2bc91', '#a96749', '#d79263', '#794939'][hash % 4];
  const hair = ['#282038', '#522f2c', '#bc6637', '#f1ce86'][(hash >> 3) & 3];
  const ink = '#182638';
  return <svg viewBox="0 0 100 100" aria-hidden="true" width="100%" height="100%">
    <circle cx="50" cy="47" r="42" fill="white" opacity=".13" />
    <path d="M9 108Q12 76 50 76T91 108" fill={ink} />
    <path d="M40 61V80Q50 93 60 80V61" fill={skin} />
    <rect x="18" y="42" width="64" height="16" rx="8" fill={skin} />
    <rect x="25" y="17" width="50" height="58" rx="24" fill={skin} />
    <path fill={hair} d={hash & 32 ? 'M23 46Q8 16 37 14Q54 0 77 19Q85 31 75 47L67 30Q57 40 33 32Z'
      : 'M23 46Q6 19 29 18Q29 4 49 10Q72 1 76 20Q92 24 75 46L68 29Q60 38 48 31Q38 40 31 31Z'} />
    <g fill={ink}><ellipse cx="39" cy="48" rx="2.6" ry="3.4" /><ellipse cx="61" cy="48" rx="2.6" ry="3.4" /></g>
    <g stroke={ink} fill="none" strokeWidth="2.6" strokeLinecap="round">
      <path d="M43 61Q50 68 57 61" />
      {!!(hash & 64) && <><circle cx="39" cy="48" r="9" /><circle cx="61" cy="48" r="9" /><path d="M48 47h4" /></>}
    </g>
    <text x="50" y="96" textAnchor="middle" fontSize="10" fill="white">{initial}</text>
  </svg>;
}
