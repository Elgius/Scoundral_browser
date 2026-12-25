import { useEffect, useRef, useState } from 'react'
import type { Game } from '../api'
import { abilities, type Effect } from './economy'
import { greenRoomFace, roomFace } from './cardFaces'
import { CardArt } from './CardArt'

type Props = {
  green: boolean
  effect: Effect
  board: Game['state']
  onCancel: () => void
  onUse: (targets: string[]) => void
}

function unavailable(effect: Effect, board: Game['state']) {
  const monsters = board.room.filter(card => card.monster).length
  if ((effect === 'TRICKSTER' || effect === 'ORACLE') && !board.remainingCards) return 'The deck is empty.'
  if (effect === 'IMPOSTOR' && !monsters) return 'You need a monster in the room.'
  if (effect === 'MIRROR_MAGE' && monsters < 2) return 'You need two monsters in the room.'
  if (effect === 'TIME_THIEF' && board.extraAction) return 'You already have a fourth action.'
  if (effect === 'BLACKSMITH' && (!board.weapon || board.limit === null)) return 'Strike with a weapon before repairing it.'
}

export function JokerDialog({ green, effect, board, onUse, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const [targets, setTargets] = useState<string[]>([])
  const [name, description, count] = abilities[effect]
  const blocked = unavailable(effect, board)
  const monstersOnly = effect === 'MIRROR_MAGE' || effect === 'IMPOSTOR'
  const price = board.shopping ? board.offers.find(o => o.effect === effect)?.price : 0
  const ready = !blocked && targets.length === count
  const ranks = targets.map(id => board.room.find(c => c.id === id)!.value)
  const difference = Math.abs(ranks[0] - ranks[1])
  return <dialog ref={dialog} className="potions joker-dialog" aria-label={name} onCancel={onCancel}>
    <h2>{name}</h2>
    <p>{description}</p>
    {!blocked && count > 0 && <div className="potion-cards">
      {board.room.map(green ? greenRoomFace : roomFace).map(card => <button key={card.id} disabled={monstersOnly && !card.monster}
        aria-pressed={targets.includes(card.id)} aria-label={`${card.name}, rank ${card.value}`}
        onClick={() => setTargets(targets.includes(card.id) ? targets.filter(id => id !== card.id)
          : [...targets, card.id].slice(-count))}>
        <CardArt card={card}/>Rank {card.value}
      </button>)}
    </div>}
    <p role="status">{blocked ?? (!ready ? count === 2 ? 'Choose two monsters.' : 'Choose a card.'
      : count === 2 ? difference ? `Survivor rank ${difference}.` : 'Both monsters will disappear.'
      : 'Costs 0 actions.')}</p>
    <div className="dialog-choice">
      <button onClick={onCancel}>Back</button>
      <button disabled={!ready} onClick={() => onUse(targets)}>
        {price ? `Pay ${price} gold` : 'Use'}{board.shopping ? ' & leave' : ''}
      </button>
    </div>
  </dialog>
}

export function OracleDialog({ green, cards, close }: { green?: boolean, cards: NonNullable<Game['state']['reveal']>, close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="potions joker-dialog" aria-label="The Oracle" onClose={close}>
    <h2>The Oracle</h2>
    <p>Next in draw order</p>
    <div className="potion-cards">{cards.map(green ? greenRoomFace : roomFace).map((card, index) =>
      <div key={card.id} title={card.name}><CardArt card={card}/>
        {index + 1} · {card.suit} {card.value}
      </div>)}</div>
    <form method="dialog"><button>Close</button></form>
  </dialog>
}
