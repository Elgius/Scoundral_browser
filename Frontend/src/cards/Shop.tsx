import { useEffect, useRef, useState } from 'react'
import weapons from '../../art/jokers/weapons-dark.png'
import potions from '../../art/jokers/potions-dark.png'
import { stockShop } from './economy'
import { tiltCard, resetTilt } from './tilt'
import './shop.css'
import { Icon } from './Icon'

// The two painted sheets have slightly different row boundaries.
function offers() {
  return stockShop().map(item => {
    const weapon = item.suit === 'diamonds'
    const rows = weapon ? [18, 726, 1508] : [18, 764, 1512]
    const row = Math.floor(item.index / 2)
    const x = item.index % 2 ? 521 : 10
    const y = rows[row]
    const width = 492
    const height = rows[row + 1] - y - (row ? 0 : 16)
    return {
      ...item, monster: false,
      style: {
        backgroundImage: `url(${weapon ? weapons : potions})`,
        backgroundSize: `${102400 / width}% ${153600 / height}%`,
        backgroundPosition: `${100 * x / (1024 - width)}% ${100 * y / (1536 - height)}%`,
      },
    }
  })
}

type Offer = ReturnType<typeof offers>[number]
type Props = {
  gold: number
  hp: number
  drank: boolean
  onClose: () => void
  onBuy: (item: Offer, store: boolean) => void
}

export function Shop({ gold, hp, drank, onClose, onBuy }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [stock, setStock] = useState(offers)
  const [choice, choose] = useState(0)
  const item = stock[choice]
  const weapon = item.suit === 'diamonds'
  const poor = gold < item.price
  const blocked = !weapon && (drank || hp === 20)

  useEffect(() => { dialog.current?.showModal() }, [])

  function store() {
    onBuy(item, true)
    if (stock.length === 1) return onClose()
    setStock(stock.filter(entry => entry !== item))
    choose(0)
  }

  return <dialog className="shop" ref={dialog} aria-labelledby="shop-title" onCancel={onClose}>
    <header>
      <span className="wallet" aria-live="polite"><Icon name="coin"/>{gold} Gold</span>
      <h2 id="shop-title">Joker <em>Shop</em></h2>
      <button onClick={onClose} aria-label="Close shop">×</button>
    </header>
    <div className="stock">
      {stock.map((card, i) => <button key={card.name} aria-pressed={choice === i}
        aria-label={`${card.name}, ${card.value} ${card.suit === 'diamonds' ? 'attack' : 'HP'}, ${card.price} gold`}
        onPointerEnter={tiltCard} onPointerMove={tiltCard}
        onPointerLeave={resetTilt} onPointerCancel={resetTilt}
        onClick={() => choose(i)}>
        <span style={card.style}/>
        <b className={gold < card.price ? 'expensive' : ''}><Icon name="coin"/>{card.price}</b>
      </button>)}
    </div>
    <div className="checkout">
      <div aria-live="polite">
        <div className="offer-name">{item.name}
          <span className={weapon ? 'attack' : 'heal'}>
            {weapon ? item.value + ' ATK' : '+' + item.value + ' HP'}
          </span>
        </div>
        <small>{poor ? `Need ${item.price - gold} more gold` : blocked
          ? drank ? 'Already drank this room' : 'Full health'
          : <><Icon name="coin"/>{item.price} gold</>}</small>
      </div>
      <div className="buy">
        <button disabled={poor || blocked} onClick={() => onBuy(item, false)}>
          Buy &amp; {weapon ? 'Equip' : 'Drink'}<small>1 action</small>
        </button>
        <button disabled={poor} onClick={store}>Buy &amp; Store<small>0 actions</small></button>
      </div>
    </div>
  </dialog>
}
