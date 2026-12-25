import { animationsEnabled, subscribeMotion } from './preferences'
import type { Board, Card } from './engine'

export type Action = 'Strike' | 'Punch' | 'Equip' | 'Store' | 'Drink' | 'Flee'
type Point = { x: number, y: number }
function center(el: Element): Point {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}
function offset(a: Point, b: Point) {
  return `translate(${b.x - a.x}px,${b.y - a.y}px)`
}

export function motionEnabled() {
  return !document.hidden && animationsEnabled() &&
    typeof Element.prototype.animate === 'function'
}

// One group per phase. Cancel all effects (including forwards fills) on
// rollback, navigation, or when the next board is ready to paint.
function sequence(root: HTMLElement, signal: AbortSignal) {
  const effects: Animation[] = []
  const nodes: HTMLElement[] = []
  const unsubscribe = subscribeMotion(skip)
  function skip() {
    if (!motionEnabled()) effects.forEach(a => a.finish())
  }
  function clear() {
    document.removeEventListener('visibilitychange', skip)
    unsubscribe()
    signal.removeEventListener('abort', clear)
    effects.forEach(a => a.cancel())
    nodes.forEach(n => n.remove())
  }
  signal.addEventListener('abort', clear, { once: true })
  document.addEventListener('visibilitychange', skip)
  function play(el: Element, frames: Keyframe[], duration: number, delay = 0) {
    const effect = el.animate(frames, { duration, delay, easing: 'ease-in-out', fill: 'both' })
    effects.push(effect)
  }
  function sprite(at: Point, kind: string, text = '') {
    const node = document.createElement('div')
    node.className = 'move-sprite ' + kind
    node.setAttribute('aria-hidden', 'true')
    node.textContent = text
    node.style.left = at.x + 'px'
    node.style.top = at.y + 'px'
    root.append(node)
    nodes.push(node)
    return node
  }
  function pulse(el: Element, delay: number, color = '#ffce52') {
    play(el, [{filter:'none'}, {filter:`brightness(1.45) drop-shadow(0 0 6px ${color})`}, {filter:'none'}], 180, delay)
  }
  function fly(el: Element, from: Point, to: Point, delay: number, duration: number) {
    play(el, [
      { transform: 'scale(.65)', opacity: 0 },
      { transform: 'scale(1)', opacity: 1, offset: .18 },
      { transform: offset(from, to) + ' scale(.8)', opacity: 1, offset: .9 },
      { transform: offset(from, to) + ' scale(.3)', opacity: 0 },
    ], duration, delay)
  }
  return { play, sprite, fly, pulse, clear, done: () => Promise.allSettled(effects.map(a => a.finished)) }
}

const hand = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>('.hand button[data-card]'))

export async function feedback(root: HTMLElement, signal: AbortSignal, action: Action,
  card: (Card & { style: Partial<CSSStyleDeclaration> }) | undefined, before: Board, next: Board, commit: () => void) {
  const get = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const buttons = hand(root)
  const source = buttons.find(el => el.dataset.card === card?.id)
  const shop = root.querySelector<HTMLElement>('.shop[open]')
  const item = shop?.querySelector<HTMLElement>('.stock button[aria-pressed=true] span')
  const origin = source ?? item ?? get('.bag')
  const start = center(origin)
  const deck = center(get('.deck'))
  const weapon = get('.weapon')
  const health = get('.health')
  const combat = action === 'Strike' || action === 'Punch'
  const changedRoom = next.round !== before.round
  const carried = new Map<string, Point>()
  const { play, sprite, pulse, fly, done, clear } = sequence(root, signal)
  try {
    // A shop dialog occupies the browser's top layer. Reveal the board
    // underneath while the purchased item travels to its destination.
    if (shop) {
      shop.dataset.delivering = 'true'
      const cost = before.gold - next.gold
      if (cost > 0) {
        // Roll a temporary visual copy. Screen readers receive just the
        // final total when React commits the real board.
        const amount = get('.gold-value')
        const roll = sprite(center(amount), 'gold-roll')
        roll.style.fontSize = getComputedStyle(amount).fontSize
        const strip = document.createElement('div')
        for (let n = before.gold; n >= next.gold; n--) {
          const row = document.createElement('div')
          row.textContent = String(n)
          strip.append(row)
        }
        roll.append(strip)
        play(amount, [{opacity:0}, {opacity:0}], 420)
        play(strip, [{transform:'translateY(0)', easing:`steps(${cost}, end)`}, {transform:`translateY(-${cost}em)`}], 330)
        pulse(get('.gold'), 235)
      }
    }
    if (next.actions !== before.actions) {
      const dot = get('.actions').children[before.turn]
      if (dot) play(dot, [{}, { background: '#ffcd60', boxShadow: '0 0 10px orange' }], 110)
    }
    if (before.poison && next.actions !== before.actions && card?.potionType !== 'antidote' && (next.hp || next.poisonDeath)) {
      const point = center(health)
      const from = { x: point.x, y: point.y + 68 }
      fly(sprite(from, 'loss', '☠ −' + before.poison), from, point, 180, 240)
      pulse(health, 330, '#91ed58')
    }
    if (before.hp !== next.hp) {
      play(get('.meter div'), [{width:before.hp * 5 + '%'}, {width:next.hp * 5 + '%'}],
        150, action === 'Strike' ? 420 : 310)
    }
    if (action === 'Flee') {
      buttons.forEach((button, i) => {
        const delta = offset(center(button), deck)
        play(button, [{}, {transform:'rotateY(90deg)', offset:.28},
          {transform:delta + ' scale(.12) rotateY(180deg)', opacity:0}], 340, i * 42)
        for (const face of button.children) {
          play(face, [{opacity:1}, {opacity:0}], 45, 70 + i * 42)
        }
      })
      pulse(get('.deck'), 285)
    } else if (combat && card && source) {
      const strike = action === 'Strike'
      const blocked = strike ? Math.min(before.weapon, card.value) : 0
      const damage = card.value - blocked
      const hit = strike ? 95 : 0
      if (strike) {
        pulse(weapon, 0)
        const slash = sprite(start, 'slash')
        play(slash, [{transform:'rotate(-45deg) scaleX(0)'}, {transform:'rotate(-45deg) scaleX(1)'},
          {transform:'rotate(-45deg) scaleX(1.2)', opacity:0}], 160)
        const shield = sprite(start, 'shield', blocked + ' blocked')
        play(shield, [{opacity:0, transform:'scale(.6)'}, {opacity:1, transform:'scale(1)', offset:.15},
          {opacity:1, offset:.82}, {opacity:0}], 350, 85)
      }
      play(source, [{}, {transform:'translateX(-6px)', filter:'brightness(1.7)', offset:.2},
        {transform:'translateX(5px)', offset:.36}, {transform:'scale(.76)', opacity:0}], 280, hit)
      if (damage) {
        const from = { ...start, y: start.y - 40 }
        fly(sprite(from, 'loss', '−' + damage + ' HP'), from, center(health), hit + 90, 270)
        pulse(health, hit + 300, '#ff586e')
      }
      if (next.gold > before.gold) {
        const from = { ...start, y: start.y + 40 }
        const coins = sprite(from, 'coins', '+' + (next.gold - before.gold))
        coins.prepend(get('.gold svg').cloneNode(true))
        fly(coins, from, center(get('.gold')), hit + 185, 280)
        pulse(get('.gold'), hit + 310)
      }
      if (strike) {
        fly(sprite(start, 'rank', 'Rank ' + card.value), start, center(weapon), 415, 235)
        pulse(weapon, 500)
      }
    } else {
      const target = action === 'Drink' ? health : action === 'Store' ? get('.bag') : weapon
      const end = center(target)
      if (action === 'Drink') {
        if (source) play(source, [{}, {filter:'brightness(2)', opacity:0, transform:'scale(.7)'}], 190)
        for (let i = 0; i < 8; i++) {
          const from = { x: start.x + 35 * Math.cos(i * 2.4), y: start.y + 35 * Math.sin(i * 2.4) }
          fly(sprite(from, 'mote'), from, end, 15 * i, 290)
        }
        fly(sprite(start, 'gain', card?.potionType === 'antidote' ? 'Cured' :
          before.poison ? next.hp + ' HP left' : next.hp > before.hp ? '+' + (next.hp - before.hp) + ' HP' : 'Full HP'), start, end, 50, 360)
      } else {
        const moving = source ?? sprite(start, 'item')
        if (!source) {
          const art = document.createElement('span')
          Object.assign(art.style, card?.style)
          moving.append(art)
        }
        play(moving, [{}, { transform:'scale(1.06)', offset:.15 },
          {transform:offset(start, end) + ' scale(.13)', opacity:1, offset:.92},
          {transform:offset(start, end) + ' scale(.05)', opacity:0}], 360)
      }
      pulse(target, 290, action === 'Drink' ? '#75f6af' : '#ffce52')
      if (action === 'Store') play(target, [{scale:'1'}, {scale:'1.12'}, {scale:'1'}], 180, 280)
      if (action === 'Equip') {
        for (const lock of root.querySelectorAll<HTMLElement>('.hand .rank-lock')) {
          for (const side of [-1, 1]) {
            const half = sprite(center(lock), 'fragment')
            half.append(lock.firstElementChild!.cloneNode(true))
            half.style.clipPath = side < 0 ? 'inset(0 50% 0 0)' : 'inset(0 0 0 50%)'
            play(half, [{opacity:0}, {opacity:1, offset:.1},
              {transform:`translate(${side * 26}px, 15px) rotate(${side * 52}deg)`, opacity:0}], 200, 255)
          }
          play(lock, [{opacity:1}, {opacity:0}], 30, 255)
        }
      }
    }

    if (changedRoom && action !== 'Flee') {
      for (const button of buttons) {
        if (!next.room.some(c => c.id === button.dataset.card)) continue
        carried.set(button.dataset.card!, center(button))
        play(button, [{outline:'3px solid transparent'}, {outline:'3px solid #ffcd60',
          boxShadow:'0 0 15px #ffcd60'}], 170, combat ? 410 : 240)
      }
    }
    await done()
    if (signal.aborted) return
    commit()
  } finally {
    if (shop) delete shop.dataset.delivering
    clear()
  }
  if (!changedRoom || signal.aborted || !motionEnabled()) return
  const deal = sequence(root, signal)
  try {
    let drawn = 0
    for (const button of hand(root)) {
      const from = carried.get(button.dataset.card!)
      const pos = center(button)
      if (from) {
        deal.play(button, [{transform:offset(pos, from), filter:'drop-shadow(0 0 8px #ffd152)'}, {transform:'none', filter:'none'}], 265)
      } else {
        const delay = (carried.size ? 135 : 0) + drawn++ * 65
        deal.play(button, [
          { transform:offset(pos, deck) + ' scale(.1) rotateY(180deg)', opacity:0 },
          { opacity:1, offset:.15 }, {transform:'rotateY(90deg)', offset:.64},
          { transform:'rotateY(0deg)' }
        ], 350, delay)
        for (const face of button.children) {
          deal.play(face, [{opacity:0}, {opacity:1}], 25, delay + 208)
        }
      }
    }
    deal.pulse(get('.encounter h1'), 0)
    const reset = 215 + drawn * 55
    if (action !== 'Flee') {
      for (const dot of get('.actions').children) {
        deal.play(dot, [{background:'#ffcd60', boxShadow:'0 0 8px orange'}, {}], 145, reset)
      }
    }
    deal.pulse(get('.actions'), reset)
    await deal.done()
  } finally { deal.clear() }
}

// Called only on the action that crosses a shop threshold. Resuming an
// open shop and buying another item should not replay the entrance.
export async function revealShop(root: HTMLElement, signal: AbortSignal) {
  if (signal.aborted || !motionEnabled()) return
  const layer = root.querySelector<HTMLElement>('.shop-arrival')
  const card = layer?.querySelector<HTMLElement>('.joker-turn')
  const counter = root.querySelector<HTMLElement>('.shop-status')
  if (!layer || !card || !counter) return
  const arrival = sequence(root, signal)
  try {
    const start = offset(center(card), center(counter))
    arrival.pulse(counter, 0)
    arrival.play(layer, [{ opacity: 0 }, { opacity: 1, offset: .28 },
      { opacity: 1, offset: .88 }, { opacity: 0 }], 830)
    arrival.play(card, [
      { transform: start + ' scale(.12) rotate(-24deg) rotateY(180deg)' },
      { transform: 'perspective(800px) scale(.88) rotate(-9deg) rotateY(180deg)', offset: .31 },
      { transform: 'perspective(800px) scale(1.06) rotate(4deg) rotateY(0deg)', offset: .57 },
      { transform: 'perspective(800px) scale(1) rotate(-3deg)', offset: .79 },
      { transform: 'perspective(800px) scale(1.14) rotate(-3deg)' },
    ], 780, 50)
    await arrival.done()
  } finally { arrival.clear() }
}

export async function jokerFeedback(root: HTMLElement, signal: AbortSignal,
  effect: import('./economy').Effect, targets: string[]) {
  const fx = sequence(root, signal)
  try {
    const cards = hand(root).filter(el => targets.includes(el.dataset.card!))
    if (cards.length === 2) {
      const [a, b] = cards.map(center)
      const middle = { x: (a.x + b.x) / 2, y: a.y }
      for (const card of cards) fx.play(card, [
        { transform: 'none' },
        { transform: offset(center(card), middle) + ' scale(.85)', filter: 'brightness(2)', offset: .65 },
        { transform: 'none', opacity: .25 },
      ], 460)
    } else if (cards.length) {
      fx.play(cards[0], [{ transform: 'none' },
        { transform: effect === 'REAP' ? 'scale(.1)' : 'rotateY(90deg)', opacity: 0, filter: 'brightness(2)' }], 300)
    } else {
      const selector = effect === 'TIME_THIEF' ? '.actions' : effect === 'BLACKSMITH' ? '.weapon' : '.deck'
      const stat = root.querySelector('.hud ' + selector)
      if (stat) fx.pulse(stat, 0)
    }
    await fx.done()
  } finally {
    fx.clear()
  }
}
