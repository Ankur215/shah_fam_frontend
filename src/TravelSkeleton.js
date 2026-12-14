// Grey placeholders shaped like the content that is loading, so the page
// does not jump when it arrives. Screen readers hear the label instead.
export function SkeletonCards({ label, count = 3 }) {
  return <div className="tx-skeleton-wrap" role="status">
    <span className="visually-hidden">{label}</span>
    <div className="tx-card-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => <div key={index} className="tx-card tx-skeleton-card">
        <span className="tx-skel tx-skel-image" />
        <span className="tx-card-body">
          <span className="tx-skel tx-skel-line tx-skel-title" />
          <span className="tx-skel tx-skel-line" />
          <span className="tx-skel tx-skel-line tx-skel-short" />
        </span>
      </div>)}
    </div>
  </div>;
}

export function SkeletonDetail({ label }) {
  return <div className="tx-section" role="status">
    <span className="visually-hidden">{label}</span>
    <div aria-hidden="true" className="tx-stack">
      <span className="tx-skel tx-skel-hero" />
      <span className="tx-skel tx-skel-line tx-skel-short" />
      <div className="card-panel tx-stack">
        <span className="tx-skel tx-skel-line tx-skel-title" />
        <span className="tx-skel tx-skel-line" />
        <span className="tx-skel tx-skel-line" />
        <span className="tx-skel tx-skel-line tx-skel-short" />
      </div>
    </div>
  </div>;
}

export function SkeletonDashboard({ label }) {
  return <div className="tx-dashboard" role="status">
    <span className="visually-hidden">{label}</span>
    <div className="tx-stat-grid" aria-hidden="true">
      {[0, 1, 2, 3].map((index) => <span key={index} className="tx-skel tx-skel-stat" />)}
    </div>
    <div className="tx-two-col" aria-hidden="true">
      {[0, 1].map((index) => <div key={index} className="card-panel tx-stack">
        <span className="tx-skel tx-skel-line tx-skel-title" />
        {[0, 1, 2, 3].map((row) => <span key={row} className="tx-skel tx-skel-row" />)}
      </div>)}
    </div>
  </div>;
}

export function SkeletonMap({ label }) {
  return <div className="tx-map-page" role="status">
    <span className="visually-hidden">{label}</span>
    <span className="tx-skel tx-skel-map" aria-hidden="true" />
  </div>;
}
