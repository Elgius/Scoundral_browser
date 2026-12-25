import { useState } from 'react'
import { cards } from './cardFaces'
import { jokerCatalog } from './economy'
import { resolve, type GameState, type Move } from './engine'
import { jokerFace } from './jokerFace'
import { Icon } from './Icon'
import { Mist } from './Mist'
import { useAnimations } from './preferences'
import './jokerTest.css'

const jokers = jokerCatalog.map(item => jokerFace({
  ...item, price: 0, id: `test-${item.suit}-${item.index}`, monster: false,
}))
const sample = ['clubs-14', 'hearts-6', 'spades-10', 'diamonds-8'].map(id => cards.find(c => c.id === id)!)

function start(room: typeof sample): GameState {
  return {
    room, deck: [], bag: [], round: 1, turn: 0, hp: 12, weapon: 0, limit: null,
    drank: false, escapes: 0, gold: 0, actions: 0, shopping: false,
  }
}

export default function JokerTest() {
  const animations = useAnimations()
  const [deal, setDeal] = useState(sample)
  const [game, setGame] = useState(() => start(sample))
  const [reaping, setReaping] = useState(false)
  const [message, setMessage] = useState('')
  const finished = !game.room.length || !game.hp

  function reset(room: typeof sample) {
    setDeal(room)
    setGame(start(room))
    setReaping(false)
    setMessage('')
  }

  function shuffle() {
    const pool = [...cards]
    reset(sample.map(() => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]))
  }

  function play(move: Move, name: string) {
    // Open a free shop on demand, keeping all moves local to this board.
    const shop = move.type === 'PURCHASE' || move.type === 'REAP'
    const result = resolve({ ...game, shopping: shop, offers: shop ? jokers : [] }, move)
    if ('error' in result) {
      setMessage(result.error === 'ALREADY_DRANK' ? 'One potion per room. Reset to try another.'
        : result.error === 'FULL_HEALTH' ? 'Health is already full.'
        : result.error === 'CANNOT_STRIKE' ? 'Equip a fresh weapon to strike this monster.'
        : result.error)
      return
    }
    const next = result.state
    setGame(next)
    setReaping(false)
    setMessage(move.type === 'REAP' ? `Removed ${name}.`
      : move.type === 'STRIKE' || move.type === 'PUNCH' ? `${name} dealt ${game.hp - next.hp} damage.`
      : result.events.some(e => e.type === 'POTION_CONSUMED')
        ? `${name} restored ${next.hp - game.hp} HP.` : `Equipped ${name}.`)
  }

  return <main className="dungeon joker-test" data-animations={animations}>
    <Mist />
    <nav><a href="/">Main menu</a>
      <button onClick={() => reset(deal)}>Reset</button>
      <button onClick={shuffle}>Shuffle</button>
    </nav>
    <h1>Joker Test</h1>
    <div className="test-stats">
      <span><Icon name="heart" /> {game.hp}/20 HP</span>
      <span>Block {game.weapon}</span>
      <span>Strike ≤ {game.limit ?? '∞'}</span>
    </div>
    <section className="test-room" aria-label="Room cards">
      {deal.map(card => {
        if (!game.room.some(c => c.id === card.id)) return <div key={card.id} />
        const type = reaping ? 'REAP' : card.monster ? game.weapon ? 'STRIKE' : 'PUNCH'
          : card.suit === 'hearts' ? 'DRINK' : 'EQUIP'
        const action = type[0] + type.slice(1).toLowerCase()
        return <button key={card.id} disabled={finished} aria-label={`${action} ${card.name}, rank ${card.value}`}
          onClick={() => play({ type, cardId: card.id }, card.name)}>
          <span style={card.style} />{action}
        </button>
      })}
    </section>
    <div role="status">
      {message} {!game.hp ? 'You fell. Reset to retry.' : finished ? 'Room cleared!'
        : reaping ? 'Choose a room card to remove.' : !message && 'Choose a Joker to equip, heal or remove a card.'}
    </div>
    <section className="test-jokers" aria-label="Jokers">
      {jokers.map(item => {
        const effect = item.effect ? 'Reap' : item.suit === 'hearts' ? `+${item.value} HP` : `${item.value} block`
        return <button key={item.id} title={item.name} disabled={finished}
          aria-label={`${item.name}, ${effect}`} aria-pressed={item.effect ? reaping : undefined}
          onClick={() => {
            if (item.effect) {
              setReaping(!reaping)
              setMessage('')
            } else {
              setReaping(false)
              play({ type: 'PURCHASE', cardId: item.id, mode: 'USE' }, item.name)
            }
          }}>
          <span style={item.style} />{effect}
        </button>
      })}
    </section>
  </main>
}
