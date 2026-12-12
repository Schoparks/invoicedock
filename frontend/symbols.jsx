// Small line symbols share a 24-unit grid. The visible label carries the meaning.
const strokes = {
  invoices: 'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-3.5-2-3.5 2-3.5-2L5 21Z M9 8h6 M9 12h4',
  match: 'm10 4 1.6 5.1L17 11l-5.4 1.9L10 18l-1.7-5.1L3 11l5.3-1.9Z M18 2v5m-2.5-2.5h5M18 15v6m-3-3h6',
  batches: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2 M5 6h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z M3 11q9 3 18 0M12 12v2',
  settings: 'M2.5 7V6a2 2 0 0 1 2-2H9l2.5 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V7Z M3 10h18',
  groups: 'M14 8a3.6 3.6 0 1 1-7.2 0A3.6 3.6 0 1 1 14 8Z M3 19c0-6.8 14.8-6.8 14.8 0H3Z M17 5a3.4 3.4 0 0 1 0 6.4 M19 14q3.1 1 3.1 4.4h-1.4',
  mailboxes: 'M5 5h14a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 19 19H5a2.5 2.5 0 0 1-2.5-2.5v-9A2.5 2.5 0 0 1 5 5Z M3.5 6l7.3 6.3a2 2 0 0 0 2.4 0L20.5 6',
  data: 'M3 5h18v4H3z M4.5 9v9a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V9M10 13h4',
  account: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0ZM15.2 9.5a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0ZM5.5 18.5c1-5.2 12-5.2 13 0',
  exit: 'M11 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M9 12h12m-4-4 4 4-4 4',
  close: 'M6 6l12 12M18 6 6 18',
  add: 'M12 4v16M4 12h16',
  write: 'M12 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6 M10 14l.5-3 8-8a1.8 1.8 0 0 1 2.5 2.5l-8 8Z',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM16 16l5 5',
  filter: 'M3 7h4m4 0h10M3 17h10m4 0h4 M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm6 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3.5 2',
  next: 'm9 5 7 7-7 7',
  upload: 'M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4 M12 15V3M7 8l5-5 5 5',
  download: 'M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4 M12 3v12m-5-5 5 5 5-5',
  sheet: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M3 9h18M3 15h18M9 9v12',
  交通: 'M4 11l2.4-5.2A2 2 0 0 1 8.2 5h7.6a2 2 0 0 1 1.8.8L20 11M3 17v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4H3ZM5 17v2m14-2v2M6 14h2m8 0h2',
  住宿: 'M3 6v13m18 0v-6a3 3 0 0 0-3-3h-6v5M3 15h18M9 10.5a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0Z',
  餐饮: 'M4 3v5a3 3 0 0 0 6 0V3m-3 0v18M19 21V3q-5 3-4.5 10H19',
  办公: 'M4 20l1-5 11-11a2.8 2.8 0 0 1 4 4L9 19ZM14 6l4 4M5 15l4 4M14 20h6',
  通讯: 'M9 2.5h6a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-13a3 3 0 0 1 3-3ZM11 18h2',
}

export function SymbolIcon({ name, className = '' }) {
  return <svg className={`symbol ${className}`} aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={Object.hasOwn(strokes, name) ? strokes[name] : strokes.invoices} />
  </svg>
}

export function AppMark() {
  return <span className="brand-symbol" aria-hidden="true">
    <svg viewBox="0 0 48 48" fill="white">
      <rect x="10" y="9" width="22" height="28" rx="5" opacity=".48" transform="rotate(-14 21 23)"/>
      <path d="M16 14q0-4 4-4h14q4 0 4 4v23q0 2-1.8 1L32 35.5 27 39l-5-3.5-4.2 2.5q-1.8 1-1.8-1Z"/>
      <path d="M22 18h10m-10 6h7" stroke="#1779ed" strokeWidth="2.6" strokeLinecap="round"/>
    </svg>
  </span>
}

// The two totals use a filed receipt and a sent receipt as visual anchors.
export function OverviewArt({ sent }) {
  return <svg viewBox="0 0 154 122" className="overview-art" aria-hidden="true" fill="none">
    {sent ? <>
      <defs>
        <linearGradient id="wing" x2=".65" y2="1">
          <stop stopColor="#c6b8ff"/><stop offset="1" stopColor="#6242ed"/>
        </linearGradient>
        <linearGradient id="crease" x2="1" y2=".45">
          <stop stopColor="#624de0"/><stop offset="1" stopColor="#b4b6ff"/>
        </linearGradient>
        <linearGradient id="tip" x2=".65" y2="1">
          <stop stopColor="white"/><stop offset="1" stopColor="#b5a3fd"/>
        </linearGradient>
      </defs>
      <path d="M0 90c20-21 48-9 38 2C26 105 7 85 53 70" stroke="#9582ef" strokeWidth="2" strokeDasharray="3 6" strokeLinecap="round"/>
      <g transform="rotate(7 92 55)" strokeLinejoin="round">
        <path d="m39 59 86-49-40 81q-2 4-5-1L67 68Z" fill="url(#crease)"/>
        <path d="m80 90 7-19 16 8-18 13q-4 3-5-2" fill="#664be6"/>
        <path d="m40 57 82-48q6-3 2 2L67 69l-27-6q-7-2 0-6Z" fill="url(#tip)" stroke="white"/>
        <path d="m77 67 46-57q3-4 3 1l-8 82q-.5 6-6 2Z" fill="url(#wing)" stroke="#ede8ff" strokeWidth="1.4"/>
      </g>
    </> : <>
      <defs>
        <linearGradient id="file" x2=".9" y2=".65">
          <stop stopColor="#68d7ff"/><stop offset=".68" stopColor="#147ffb"/><stop offset="1" stopColor="#065ce5"/>
        </linearGradient>
        <linearGradient id="pocket" x2=".25" y2="1">
          <stop stopColor="#a2e5ff" stopOpacity=".92"/><stop offset="1" stopColor="#2690ff" stopOpacity=".94"/>
        </linearGradient>
      </defs>
      <g transform="rotate(-8 76 66)">
        <path d="M28 40q0-9 9-9h24l10 9h46q9 0 9 9v44q0 10-10 10H38q-10 0-10-10Z" fill="url(#file)"/>
        <rect x="43" y="28" width="65" height="54" rx="6" fill="#b8eaff" transform="rotate(-8 76 56)"/>
        <g transform="rotate(15 82 50)">
          <rect x="51" y="15" width="62" height="69" rx="7" fill="white" stroke="#daedff"/>
          <path d="M63 29h23M63 38h36M63 47h29" stroke="#b2d7ff" strokeWidth="4" strokeLinecap="round"/>
        </g>
        <path d="M30 61q-1-8 8-8h84q9 0 8 9l-5 34q-1 8-10 8H43q-9 0-10-9Z" fill="url(#pocket)" stroke="#e6f7ff" strokeWidth="1.6"/>
        <path d="M46 68h16" stroke="white" strokeWidth="4" strokeLinecap="round" opacity=".86"/>
      </g>
      <circle cx="117" cy="87" r="18" fill="#0671f5" stroke="white" strokeWidth="3"/>
      <path d="m109 87 5 5 10-11" stroke="white" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"/>
    </>}
  </svg>
}
