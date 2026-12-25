import { useEffect, useRef, useState } from 'react'
import { jokerFace } from './jokerFace'
import { tiltCard, resetTilt } from './tilt'
import './shop.css'
import { abilities, type Effect } from './economy'
import { Icon } from './Icon'

type Offer = ReturnType<typeof jokerFace>
type Props = {
  tutorial?: boolean
  stock: Offer[]
  onSpecial: (effect: Effect) => void
  pending: boolean
  gold: number
  hp: number
  poison?: number
  drank: boolean
  onClose: () => void
  onBuy: (item: Offer, store: boolean) => void
}

export function Shop({ tutorial, stock, onSpecial, pending, gold, hp, poison = 0, drank, onClose, onBuy }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [choice, choose] = useState(0)
  const item = stock[choice] ?? stock[0]
  const weapon = item.suit === 'diamonds'
  const effect = item.effect
  const left = Math.max(0, Math.min(20, hp + (weapon ? 0 : item.value)) - poison)
  const poor = gold < item.price
  const blocked = !weapon && (drank || hp === 20)

  useEffect(() => { dialog.current?.showModal() }, [])

  function store() {
    onBuy(item, true)
    choose(0)
  }

  return <dialog className="shop" ref={dialog} aria-labelledby="shop-title" onCancel={event => { event.preventDefault(); if (!pending) onClose() }}>
    <header>
      <span className="wallet" aria-live="polite"><Icon name="coin"/>{gold} Gold</span>
      <h2 id="shop-title">Joker <em>Shop</em></h2>
      <button onClick={onClose} disabled={pending} aria-label="Close shop">×</button>
    </header>
    {tutorial && !effect && <div className="shop-lesson">Store for 0 actions or use now for 1 and leave. The next shop opens in 15 actions.</div>}
    <div className="stock" inert={pending}>
      {stock.map((card, i) => <button key={card.name} aria-pressed={choice === i}
        aria-label={card.effect ? `${card.name}, ${abilities[card.effect][1]} ${card.price} gold` : `${card.name}, ${card.value} ${card.suit === 'diamonds' ? 'block' : 'HP'}, ${card.price} gold`}
        onPointerEnter={tiltCard} onPointerMove={tiltCard}
        onPointerLeave={resetTilt} onPointerCancel={resetTilt}
        onClick={() => choose(i)}>
        <span style={card.style}/>
        <b className={gold < card.price ? 'expensive' : ''}> {!card.price ? 'Free' : <><Icon name="coin"/>{card.price}</>}</b>
      </button>)}
    </div>
    <div className="checkout">
      {effect ? <>
        <div aria-live="polite">
          <div className="offer-name">{item.name}</div>
          <small>{abilities[effect][1]}</small>
          <small>{poor ? `Need ${item.price - gold} more gold` : '0 actions · Use now and leave or store for later'}</small>
        </div>
        <div className="shop-actions" inert={pending}>
          <button disabled={poor} onClick={() => onSpecial(effect)}>Use now</button>
          <button disabled={poor} onClick={store}>Store in inventory</button>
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
            Buy &amp; {weapon ? 'Equip' : 'Drink'}<small>{poison ? left ? `${left} HP after poison` : 'Fatal' : '1 action'}</small>
          </button>
          <button disabled={poor} onClick={store}>Buy &amp; Store<small>0 actions</small></button>
        </div>
      </>}
    </div>
    <div className="shop-actions departure">
      <button className="quit-shop" disabled={pending} onClick={onClose} aria-describedby="shop-gold">
        {pending ? 'Saving…' : 'Continue adventure'}
      </button>
      <small id="shop-gold">Unspent gold carries over within this run.</small>
    </div>
  </dialog>
}
