// A two-sided card, turned by the same cancellable timeline as the deal.
export function JokerArrival() {
  return <div className="shop-arrival" aria-hidden="true">
    <div className="joker-turn">
      <div className="joker-back"><span>♦</span></div>
      <div className="joker-front">
        <b>J</b>
        <svg viewBox="0 0 40 40" shapeRendering="crispEdges">
          <path fill="#30102f" d="M2 16V8h3V5h7v2h3V4h3V1h6v3h3v7h3V8h7v3h2v9h-7v-4h-2v10h-3v3h-2v2h5v3h3v4H7v-4h3v-3h5v-2h-2v-3h-3V15H8v3H2z"/>
          <path fill="#df294d" d="M4 13V9h3V7h5v2h3v3h2v4h-5v-3H9v-2H6v2zm14 3V7h2V3h3v2h2v11z"/>
          <path fill="#7543bd" d="M14 9h3V6h2V4h2v8h-2v4h-2v-4h-3zm9 7v-4h6v-2h6v2h2v5h-3v-3h-4v2z"/>
          <path fill="#ffc23c" d="M2 14h5v5H2zm31 3h5v5h-5zM24 6h5v5h-5zM11 16h18v2H11z"/>
          <path fill="#fff0cd" d="M3 14h2v2H3zm31 3h2v2h-2zM25 6h2v2h-2zM12 18h16v7h-3v3h-3v2h-4v-2h-3v-3h-3z"/>
          <path fill="#30102f" d="M14 19h2v1h2v3h-3v-2h-1zm12 0h-2v1h-2v3h3v-2h1zm-9 6h6v1h-2v2h-2v-2h-2z"/>
          <path fill="#ef3656" d="M19 22h2v2h-2zm-7 10h4v2h3v3H9v-2h3zm10 2h3v-2h3v3h3v2h-9z"/>
          <path fill="#ffc23c" d="M18 33h4v4h-4z"/>
        </svg>
        <strong>Joker Shop</strong>
        <b>J</b>
      </div>
    </div>
  </div>
}
