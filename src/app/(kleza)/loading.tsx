/**
 * Shown the moment a client screen is opened, while its data loads: the
 * screen's shape in grey, so the click visibly landed. The sidebar stays.
 */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="bar" style={{ minHeight: 74 }}>
        <div className="client">
          <div className="skel" style={{ width: 40, height: 40, borderRadius: 10 }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="skel" style={{ width: 180, height: 16 }} />
            <div className="skel" style={{ width: 260, height: 12 }} />
          </div>
        </div>
        <div className="skel" style={{ width: 300, height: 38 }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="skel" style={{ width: 220, height: 24 }} />
        <div className="skel" style={{ width: 160, height: 13 }} />
      </div>
      <div className="kstrip">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="k" style={{ minHeight: 104 }}>
            <div className="skel" style={{ width: '60%', height: 12 }} />
            <div className="skel" style={{ width: '45%', height: 24 }} />
            <div className="skel" style={{ width: '70%', height: 12 }} />
          </div>
        ))}
      </div>
      <div className="split">
        <div className="card" style={{ minHeight: 320 }}>
          <div className="skel" style={{ width: 180, height: 16, marginBottom: 18 }} />
          <div className="skel" style={{ width: '100%', height: 230 }} />
        </div>
        <div className="card" style={{ minHeight: 320 }}>
          <div className="skel" style={{ width: 140, height: 16, marginBottom: 18 }} />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="skel" style={{ width: `${90 - i * 8}%`, height: 12, marginBottom: 12 }} />
          ))}
        </div>
      </div>
    </div>
  );
}
