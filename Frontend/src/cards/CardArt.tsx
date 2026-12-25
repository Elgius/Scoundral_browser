import type { greenRoomFace, roomFace } from './cardFaces'
import type { jokerFace } from './jokerFace'

export type Card = ReturnType<typeof roomFace | typeof greenRoomFace | typeof jokerFace>

export function CardArt({ card }: { card: Card }) {
  if (!('green' in card)) return <span style={card.style} data-rank={'rankOverride' in card ? card.rankOverride : undefined}/>
  const rank = ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' } as Record<number, string>)[card.value] ?? card.value
  const suit = { clubs: '♣', spades: '♠', diamonds: '♦', hearts: '♥' }[card.suit]
  return <span className="forest-card" data-suit={card.suit} aria-hidden="true">
    {card.poison && <strong className="venom">☠ {card.poison}</strong>}
    <em>{rank}{suit}</em><i style={card.style}/><em>{rank}{suit}</em>
  </span>
}
