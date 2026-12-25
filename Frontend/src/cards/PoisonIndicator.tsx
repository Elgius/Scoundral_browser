import './poisonIndicator.css'

function Skull() {
  return (
    <svg viewBox="0 0 20 20" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#122817" d="M6 1h8v1h3v2h2v9h-2v2h-2v4H5v-4H3v-2H1V4h2V2h3z"/>
      <path fill="#4da935" d="M6 2h8v1h3v2h1v7h-2v2h-2v4H6v-4H4v-2H2V5h1V3h3z"/>
      <path fill="#abfa50" d="M6 2h8v1h2v2h1v6h-2v2h-2v4H6v-4H4v-2H2V5h2V3h2z"/>
      <path fill="#efffba" d="M6 3h6v1H6v1H5v2H3V5h1V4h2z"/>
      <path fill="#132714" d="M4 8h3v1h2v3H5v-1H4zm12 0v3h-1v1h-4V9h2V8h3zM9 12h2v2H9zm-1 3h1v3H8zm3 0h1v3h-1z"/>
    </svg>
  )
}

export function PoisonBurst({ damage, onFinish }: { damage: number, onFinish: () => void }) {
  return <div className="poison-burst" aria-hidden="true" onAnimationEnd={event => {
    if (event.target === event.currentTarget) onFinish()
  }}>
    <div className="poison-cloud">
      <Skull/>
      <strong>Poisoned</strong>
      <small>−{damage} HP per action</small>
    </div>
  </div>
}

export function PoisonIndicator({ damage }: { damage: number }) {
  if (!damage) return <>No poison</>
  return <span className="poison-indicator">
    <span key={damage} className="poison-skull" role="img" aria-label="Poisoned">
      <Skull/>
    </span>
    −{damage} HP/action
  </span>
}
