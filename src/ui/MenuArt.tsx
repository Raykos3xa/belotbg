const icons = {
  history: <path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2" />,
  stats: <path d="M3 20h18M5 16v-5h3v5m3 0V4h3v12m3 0V8h3v8" />,
  solo: <><rect x="3" y="7" width="18" height="14" rx="4" /><path d="M12 3v4M10 3h4M1 12v4m22-4v4M8 12v2m8-2v2m-6 3h4" /></>,
  friends: <><circle cx="9" cy="8" r="4" /><path d="M2 21v-2a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v2M16 4a4 4 0 0 1 0 8m2 2q4 1 4 6" /></>,
  play: <path d="M6 4v16l14-8z" fill="currentColor" />,
  plus: <path d="M4 12h16M12 4v16" />,
  book: <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />,
  trophy: <path d="M6 3h12v5a6 6 0 0 1-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 2v6m-4 1h8" />,
  settings: <><circle cx="12" cy="12" r="3.4" /><path d="m10 2-.6 2.3-2 .9L5 4.5 2.7 8l1.8 1.9v4.2L2.7 16 5 19.5l2.4-.7 2 .9L10 22h4l.6-2.3 2-.9 2.4.7 2.3-3.5-1.8-1.9V9.9L21.3 8 19 4.5l-2.4.7-2-.9L14 2z" /></>,
};

export function MenuIcon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
}

// A two-way court illustration, drawn once for both halves of the card.
function King() {
  return (
    <g stroke="#19212b" strokeWidth="1.1" strokeLinejoin="round">
      <path fill="#c3312b" d="M17 73V58l21-12h20l17 12v15z" />
      <path fill="#194465" d="M17 73V61l12-6 24 18zm58 0H48l19-20 8 5z" />
      <path fill="#edba4d" d="m26 57 6-5 24 21h-9zm43-2L54 73h-8l17-22z" />
      <path fill="#28262a" d="M30 24h30q9 8 3 19l2 6-11 4-7 10-15-12-4-13z" />
      <path fill="#fff2cf" d="M36 26h19l-1 7 3 1q0 5-5 5l-4 8-11-2-3-6-3-1 4-5z" />
      <path fill="none" d="m39 33-2 5h3m-3-6 6-1m-5 3h3m9-5q-2 11 7 14m-11-9q-3 3-1 5" />
      <path fill="#22212a" d="M41 39q-5-1-7 4l6-1q6 3 9-1z" />
      <path fill="none" stroke="#fcda88" d="M32 28q-6 8 0 15m27-13q7 6 0 11l3 5m-11-6q0 9-8 13m2-7-4 5m14-6-5 9m-17-7 5 6" />
      <path fill="#edb94c" d="m32 28-5-16 10 6 6-9 6 9 11-6-4 16z" />
      <path fill="#bc3028" d="M31 22h26l-1 4H32zm12-9 3 6h-6z" />
      <path fill="#ffe39a" d="M32 24h24m-15 0 3-4 3 4-3 4zM23 69l4-5 4 5-4 4zm42 0 4-5 4 5-4 4z" />
      <path fill="#edb94c" d="M68 35h3v29h-3zM65 31l5-9 5 9-5 6zM64 39h11v3H64z" />
      <path fill="#fff2cf" d="M64 58q2-7 6-6l4 3-2 7h-7z" />
    </g>
  );
}

const hand = [['J', '♣'], ['Q', '♦'], ['A', '♠'], ['K', '♥']];

export function MenuHand() {
  return (
    <div className="menu-hand" aria-hidden="true">
      {hand.map(([rank, suit], index) => (
        <svg key={rank} viewBox="0 0 94 140" className={`menu-card fan-index-${index}`}>
          <rect x=".5" y=".5" width="93" height="139" rx="7" fill="#fffaed" stroke="#d7caab" />
          <rect x="4" y="4" width="86" height="132" rx="4" fill="none" stroke="#d7caab" strokeWidth=".65" />
          {[0, 180].map((angle) => (
            <g key={angle} transform={`rotate(${angle} 47 70)`} fill={index % 2 ? '#bf2e2b' : '#19212b'} textAnchor="middle">
              <text x="14" y="23" fontFamily="Georgia, serif" fontWeight="bold" fontSize="20">{rank}</text>
              <text x="14" y="39" fontSize="18">{suit}</text>
              {rank === 'K' ? <King /> : angle === 0 && <text x="47" y="92" fontSize="68">{suit}</text>}
            </g>
          ))}
        </svg>
      ))}
    </div>
  );
}
