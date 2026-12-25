import { useRef, useState } from 'react'
import { greenRoomFace, roomFace } from './cardFaces'
import { CardArt } from './CardArt'
import { DeckPicker } from './DeckPicker'
import { buildDeck } from './deck'
import { abilities, jokerCatalog, type Effect } from './economy'
import { actionLimit, resolve, type Card, type GameState, type Move, type PlayingDeck } from './engine'
import { jokerFace } from './jokerFace'
import { Icon } from './Icon'
import { PoisonBurst, PoisonIndicator } from './PoisonIndicator'
import { Mist } from './Mist'
import { useAnimations } from './preferences'
import './jokerTest.css'

const jokers = jokerCatalog.map(item => jokerFace({
  ...item, price: 0, id: `test-${item.suit}-${item.index}`, monster: false,
}))
const specials = jokers.filter(item => item.effect)
const sample = ['clubs-14', 'hearts-6', 'spades-10', 'diamonds-8']
const scenarios: Record<string, string[]> = {
  'Practice': sample,
  'Time Thief': ['hearts-6', 'diamonds-8'],
  'Trickster': sample,
  'Oracle': sample,
  'Mirror Mage': ['clubs-14', 'spades-12', 'hearts-6', 'diamonds-8'],
  'Equal ranks': ['clubs-10', 'spades-10', 'hearts-6', 'diamonds-8'],
  'Rank 1': ['clubs-14', 'spades-13', 'hearts-6', 'diamonds-8'],
  'Blacksmith': ['clubs-14', 'hearts-6', 'spades-10', 'diamonds-7'],
  'Impostor': ['clubs-14', 'spades-8', 'clubs-3', 'spades-11'],
  'Empty deck': sample,
  'Inventory': sample,
}
function start(name: string, deck: PlayingDeck): GameState {
  const pool = buildDeck(deck)
  const draw = (id: string) => pool.splice(pool.findIndex(c => c.id === id), 1)[0]
  const room = name === 'Shuffle'
    ? sample.map(() => pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
    : scenarios[name].map(draw)
  const worn = name === 'Blacksmith'
  if (worn) draw('diamonds-8')
  const time = name === 'Time Thief'
  if (time) { draw('clubs-2'); draw('spades-2') }
  const preview = name === 'Oracle' ? ['clubs-12', 'diamonds-7', 'hearts-8', 'spades-4'].map(draw) : []
  // Keep a survivable poison encounter and a cure handy in the default fixture.
  if (deck === 'green' && name === 'Practice') {
    room.find(c => c.id === 'spades-10')!.poison = 2
    const heart = room.find(c => c.suit === 'hearts')!
    if (heart.potionType !== 'antidote') {
      pool.find(c => c.potionType === 'antidote')!.potionType = 'health'
      heart.potionType = 'antidote'
    }
  }
  return {
    ...(deck === 'green' && { poison: 0, drankAntidote: false }),
    room, deck: name === 'Empty deck' ? [] : [...preview, ...pool],
    bag: name === 'Inventory' ? specials : [], round: 1, turn: time ? 2 : 0,
    hp: 12, weapon: worn ? 8 : 0, limit: worn ? 4 : null,
    drank: false, escapes: 3, gold: 0, actions: time ? 2 : 0, shopping: false,
  }
}

const errors: Record<string, string> = {
  ALREADY_DRANK: 'Only one health potion per room.',
  ALREADY_CURED: 'Only one antidote per room.',
  NOT_POISONED: 'You are not poisoned.',
  FULL_HEALTH: 'Health is already full.',
  CANNOT_STRIKE: 'Repair or replace your weapon to strike this monster.',
  EMPTY_DECK: 'The deck is empty.',
  ALREADY_EXTENDED: 'Time Thief is already active this room.',
  NO_WORN_WEAPON: 'Strike with a weapon before repairing it.',
}
type Selection = { effect: Effect, mode: 'choose' | 'now' | 'bag', first?: string }

export default function JokerTest() {
  const animations = useAnimations()
  const [burst, setBurst] = useState(0)
  const picker = useRef<HTMLDialogElement>(null)
  const [deck, setDeck] = useState<PlayingDeck>('original')
  const face = deck === 'green' ? greenRoomFace : roomFace
  const [scenario, setScenario] = useState('Practice')
  const [deal, setDeal] = useState(() => start('Practice', deck))
  const [game, setGame] = useState(deal)
  const [slots, setSlots] = useState(deal.room)
  const [selection, select] = useState<Selection>()
  const [message, setMessage] = useState('')
  const [reveal, setReveal] = useState<Card[]>([])
  const finished = !game.room.length || !game.hp
  const choosing = selection?.mode === 'choose'
  const effect = selection?.effect
  const monstersOnly = effect === 'MIRROR_MAGE' || effect === 'IMPOSTOR'

  function reset(name = scenario, next = deal) {
    setScenario(name)
    setBurst(0)
    setDeal(next)
    setGame(next)
    setSlots(next.room)
    select(undefined)
    setReveal([])
    setMessage('')
  }

  function play(move: Move, label: string, shop = false) {
    const result = resolve({ ...game, shopping: shop, offers: shop ? jokers : [] }, move, () => [])
    select(undefined)
    if ('error' in result) {
      setMessage(errors[result.error] ?? result.error)
      return
    }
    // The playground offers the entire catalog between moves instead of scheduled visits.
    const next = { ...result.state, shopping: false, offers: [] }
    if (animations && next.poison && next.poison > (game.poison ?? 0)) setBurst(next.poison)
    setGame(next)
    const { type, payload } = result.events[0]
    if (next.round !== game.round) setSlots(next.room)
    else if ('replacement' in payload) {
      setSlots(slots.map(c => c.id === (payload.card as Card).id ? payload.replacement as Card : c))
    }
    if (type === 'DECK_REVEALED') setReveal(payload.cards as Card[])
    setMessage(move.type === 'PURCHASE' && move.mode === 'STORE' ? `Stored ${label}.`
      : type === 'MONSTERS_DUELLED' ? payload.value ? `Survivor is now rank ${payload.value}.` : 'Both monsters were destroyed.'
      : payload.replacement ? `${label} revealed ${face(payload.replacement as Card).name}.`
      : type === 'MONSTER_ATTACKED' ? `${label} dealt ${payload.damage} damage.`
      : type === 'ROOM_ESCAPED' ? 'Escaped to the next room.'
      : `Used ${label}.`)
  }

  function activate(effect: Effect, mode: 'now' | 'bag', targets: string[] = []) {
    const [name, , count] = abilities[effect]
    setMessage('')
    if (targets.length < count) {
      if ((effect === 'MIRROR_MAGE' || effect === 'IMPOSTOR') && game.room.filter(c => c.monster).length < count) {
        select(undefined)
        setMessage(count === 2 ? 'Choose a room with two monsters.' : 'No monsters in this room.')
      } else select({ effect, mode, first: targets[0] })
      return
    }
    play({ type: 'JOKER', effect, targets }, name, mode === 'now')
  }

  return <main className="dungeon joker-test" data-animations={animations}>
    <Mist />
    {animations && !finished && burst > 0 && burst === game.poison &&
      <PoisonBurst key={burst} damage={burst} onFinish={() => setBurst(0)}/>}
    <nav><a href="/">Main menu</a>
      <button aria-haspopup="dialog" onClick={() => picker.current?.showModal()}>
        Deck · {deck === 'green' ? 'Green Series' : 'Original'} ▾
      </button>
      <select aria-label="Scenario" value={scenario} onChange={e => reset(e.target.value, start(e.target.value, deck))}>
        {[...Object.keys(scenarios), 'Shuffle'].map(name => <option key={name}>{name}</option>)}
      </select>
      <button onClick={() => reset()}>Reset</button>
      <button onClick={() => reset('Shuffle', start('Shuffle', deck))}>Shuffle</button>
    </nav>
    <DeckPicker dialog={picker} testDeck={deck} replacing={false} busy={false} onStart={next => {
      picker.current?.close()
      setDeck(next)
      reset(scenario, start(scenario, next))
    }}/>
    <h1>Joker Test</h1>
    <div className="test-stats">
      <span><Icon name="heart" /> {game.hp}/20 HP</span>
      {deck === 'green' && !finished && <span role="status"><PoisonIndicator damage={game.poison ?? 0}/></span>}
      <span>Block {game.weapon}</span><span>Strike ≤ {game.limit ?? '∞'}</span>
      <span>Actions {game.turn}/{actionLimit(game)}</span>
      <span>Deck {game.deck.length}</span><span>Room {game.round}</span>
      <button disabled={!!selection || finished || !game.escapes || !game.deck.length}
        onClick={() => play({ type: 'FLEE' }, 'Escape')}>Flee ({game.escapes})</button>
    </div>
    <section className="test-room" aria-label="Room cards">
      {slots.map(slot => {
        const card = game.room.find(c => c.id === slot.id)
        if (!card) return <div key={slot.id} />
        const type = card.monster ? game.weapon ? 'STRIKE' : 'PUNCH' : card.suit === 'hearts' ? 'DRINK' : 'EQUIP'
        const action = selection ? 'Select' : card.potionType === 'antidote' ? 'Cure' : type[0] + type.slice(1).toLowerCase()
        const first = selection?.first
        const name = face(card).name
        return <button key={card.id} disabled={finished || choosing || (monstersOnly && !card.monster)}
          aria-pressed={first === card.id} aria-label={`${action} ${name}, rank ${card.value}`}
          onClick={() => {
            if (!selection) play({ type, cardId: card.id }, name)
            else if (selection.mode !== 'choose') activate(selection.effect, selection.mode,
              first === card.id ? [] : first ? [first, card.id] : [card.id])
          }}>
          <CardArt card={face(card)} />{first === card.id ? 'Selected' : action}
        </button>
      })}
    </section>
    <div role="status">
      {!game.hp ? 'You fell. Reset to retry.' : finished ? 'Dungeon cleared!'
        : selection ? abilities[selection.effect][0] + ' · ' + (choosing ? abilities[selection.effect][1]
          : selection.first ? 'Choose a second monster.' : monstersOnly ? 'Choose a monster.' : 'Choose a room card.')
        : message || 'Choose a Joker or play a room card.'}
    </div>
    {!finished && (selection || game.bag.length > 0) && <div className="test-inventory">
      {selection ? <>
        {choosing && <>
          <button onClick={() => activate(selection.effect, 'now')}>Use now</button>
          <button onClick={() => play({ type: 'PURCHASE', cardId: specials.find(c => c.effect === effect)!.id,
            mode: 'STORE' }, abilities[selection.effect][0], true)}>Store in inventory</button>
        </>}
        <button onClick={() => select(undefined)}>Cancel</button>
      </> : specials.map(({ effect, name }) => {
        const count = game.bag.filter(c => c.effect === effect).length
        return effect && count ? <button key={effect} onClick={() => activate(effect, 'bag')}>Use {name} ({count})</button> : null
      })}
    </div>}
    <section className="test-jokers" aria-label="Special Jokers">
      {specials.map(item => <button key={item.id} title={abilities[item.effect!][1]} disabled={finished}
        aria-pressed={effect === item.effect} onClick={() => {
          setMessage('')
          select(effect === item.effect ? undefined : { effect: item.effect!, mode: 'choose' })
        }}><span style={item.style} />{item.name}</button>)}
    </section>
    <section className="test-jokers test-items" aria-label="Weapons and potions">
      {jokers.filter(item => !item.effect).map(item => <button key={item.id} title={item.name}
        disabled={finished || !!selection} onClick={() => play({ type: 'PURCHASE', cardId: item.id, mode: 'USE' }, item.name, true)}>
        <span style={item.style} />{item.suit === 'hearts' ? `+${item.value} HP` : `${item.value} block`}
      </button>)}
    </section>
    {reveal.length > 0 && <dialog aria-label="The Oracle" ref={el => { if (el && !el.open) el.showModal() }}
      onClose={() => setReveal([])}>
      <h2>The Oracle</h2>
      <section className="test-room" aria-label="Next cards in draw order">
        {reveal.map((card, i) => <div key={card.id}><CardArt card={face(card)} />{i + 1} · {card.suit} {card.value}</div>)}
      </section>
      <form method="dialog"><button>Close</button></form>
    </dialog>}
  </main>
}
