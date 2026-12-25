import { useState, type RefObject } from 'react'
import type { PlayingDeck } from './engine'
import { CardArt } from './CardArt'
import { cards, greenRoomFace, roomFace } from './cardFaces'

const decks = [
  { id: 'original', title: 'Original', detail: 'Classic rules' },
  { id: 'green', title: 'Green Series', detail: 'Poison & antidotes' },
  { id: 'darkness', title: 'Darkness', detail: 'Coming soon' },
] as const

function DeckImage({ id }: { id: typeof decks[number]['id'] }) {
  const green = id === 'green'
  const face = green ? greenRoomFace : roomFace
  return <span className="deck-image" aria-hidden="true">
    {['diamonds-10', 'hearts-9', 'clubs-14'].map(key => {
      const card = cards.find(c => c.id === key)!
      return <CardArt key={key} card={face(green && card.suit === 'hearts' ? { ...card, potionType: 'antidote' } : card)}/>
    })}
  </span>
}

type Props = {
  dialog: RefObject<HTMLDialogElement | null>
  testDeck?: PlayingDeck
  replacing: boolean
  busy: boolean
  onStart: (deck: PlayingDeck) => void
}

export function DeckPicker({ dialog, testDeck, replacing, busy, onStart }: Props) {
  const [deck, select] = useState<PlayingDeck>(testDeck ?? 'original')
  return <dialog ref={dialog} className="deck-picker" aria-labelledby="deck-heading"
    onClose={() => { if (testDeck) select(testDeck) }}
    onCancel={event => { if (busy) event.preventDefault() }}>
    <h2 id="deck-heading">Choose your deck</h2>
    <div role="group" aria-label="Deck for new games">
      {decks.map(({ id, title, detail }) => <button key={id} data-deck={id}
        disabled={busy || id === 'darkness'} aria-pressed={deck === id}
        onClick={() => { if (id !== 'darkness') select(id) }}>
        <DeckImage id={id}/>
        <strong>{title}</strong>
        <small>{detail}</small>
      </button>)}
    </div>
    {replacing && <p>Starting a new game will end your current run.</p>}
    <div className="dialog-choice">
      <button disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
      <button disabled={busy} onClick={() => onStart(deck)}>{testDeck ? 'Deal scenario' : busy ? 'Starting…' : 'Start game'}</button>
    </div>
  </dialog>
}
