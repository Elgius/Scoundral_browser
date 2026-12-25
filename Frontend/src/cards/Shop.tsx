import { useEffect, useRef, useState } from 'react'
import { jokerFace } from './jokerFace'
import { tiltCard, resetTilt } from './tilt'
import './shop.css'
import { Icon } from './Icon'

type Offer = ReturnType<typeof jokerFace>
type Props = {
  tutorial?: boolean
  stock: Offer[]
  room: { id: string, name: string, value: number, suit: string, style: React.CSSProperties }[]
  onReap: (cardId: string) => void
  pending: boolean
  gold: number
  hp: number
  drank: boolean
  onClose: () => void
  onBuy: (item: Offer, store: boolean) => void
}

export function Shop({ tutorial, stock, room, onReap, pending, gold, hp, drank, onClose, onBuy }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [choice, choose] = useState(0)
  const item = stock[choice] ?? stock[0]
  const weapon = item.suit === 'diamonds'
  const reaper = item.effect === 'REAP'
  const [target, setTarget] = useState<string>()
  const picking = reaper && target !== undefined
  const chosen = picking && room.find(card => card.id === target)
  const leave = picking ? () => setTarget(undefined) : onClose
  const poor = gold < item.price
  const blocked = !weapon && (drank || hp === 20)

  useEffect(() => { dialog.current?.showModal() }, [])

  function store() {
    onBuy(item, true)
    choose(0)
  }

  return <dialog className="shop" ref={dialog} aria-labelledby="shop-title" onCancel={event => { event.preventDefault(); if (!pending) leave() }}>
    <header>
      <span className="wallet" aria-live="polite"><Icon name="coin"/>{gold} Gold</span>
      <h2 id="shop-title">Joker <em>Shop</em></h2>
      <button onClick={leave} disabled={pending} aria-label={picking ? 'Back to shop' : 'Close shop'}>×</button>
    </header>
    {tutorial && !reaper && <div className="shop-lesson">Store for 0 actions or use now for 1 and leave. The next shop opens in 15 actions.</div>}
    <div className="stock" inert={pending}>
      {picking ? room.map(card => <button key={card.id} aria-pressed={target === card.id}
        aria-label={`${card.name}, ${card.value} of ${card.suit}`} onClick={() => setTarget(card.id)}>
        <span style={card.style}/>
      </button>) : stock.map((card, i) => <button key={card.name} aria-pressed={choice === i}
        aria-label={card.effect === 'REAP' ? 'Grim Reaper, remove one card for free' : `${card.name}, ${card.value} ${card.suit === 'diamonds' ? 'block' : 'HP'}, ${card.price} gold`}
        onPointerEnter={tiltCard} onPointerMove={tiltCard}
        onPointerLeave={resetTilt} onPointerCancel={resetTilt}
        onClick={() => choose(i)}>
        <span style={card.style}/>
        <b className={gold < card.price ? 'expensive' : ''}> {card.effect === 'REAP' ? 'Free' : <><Icon name="coin"/>{card.price}</>}</b>
      </button>)}
    </div>
    <div className="checkout">
      {reaper ? <>
        <div aria-live="polite">
          <div className="offer-name">{chosen ? chosen.name : picking ? 'Choose a room card' : item.name}</div>
          <small>{picking ? 'No damage or reward. Leaves the shop.' : 'Remove one room card · 0 gold · 0 actions'}</small>
        </div>
        <div className="shop-actions" inert={pending}>
          {picking ? <>
            <button onClick={leave}>Back</button>
            <button disabled={!chosen} onClick={() => chosen && onReap(chosen.id)}>Remove &amp; leave</button>
          </> : <button onClick={() => setTarget('')}>Choose a card</button>}
        </div>
      </> : <>
        <div aria-live="polite">
          <div className="offer-name">{item.name}
            <span className={weapon ? 'attack' : 'heal'}>
              {weapon ? 'Blocks ' + item.value : '+' + item.value + ' HP'}
            </span>
          </div>
          <small>{poor ? `Need ${item.price - gold} more gold` : blocked
            ? drank ? 'Already drank this room' : 'Full health'
            : <><Icon name="coin"/>{item.price} gold</>}</small>
        </div>
        <div className="shop-actions" inert={pending}>
          <button disabled={poor || blocked} onClick={() => onBuy(item, false)}>
            Buy &amp; {weapon ? 'Equip' : 'Drink'}<small>1 action</small>
          </button>
          <button disabled={poor} onClick={store}>Buy &amp; Store<small>0 actions</small></button>
        </div>
      </>}
    </div>
    {!picking && <div className="shop-actions departure">
      <button className="quit-shop" disabled={pending} onClick={onClose} aria-describedby="shop-gold">
        {pending ? 'Saving…' : 'Continue adventure'}
      </button>
      <small id="shop-gold">Unspent gold carries over within this run.</small>
    </div>}
  </dialog>
}
