type Cue = 'damage' | 'block' | 'heal' | 'equip' | 'store' | 'flee'

const cues = {
  damage: ['#ff555a', '.health'],
  block: ['#5ccaff', '.weapon'],
  heal: ['#50e99d', '.health'],
  equip: ['#ffce52', '.weapon'],
  store: ['#77bcff', '.bag'],
  flee: ['#cf94ff', '.escape'],
}

// Keep a transient copy of the played face so the next move can start immediately.
export function feedback(board: HTMLElement, index: number, cue: Cue, label: string) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const [color, target] = cues[cue]
  const hud = board.querySelector<HTMLElement>(target)!
  const source = board.querySelectorAll<HTMLElement>('.hand button')[index]
  const origin = source ?? board.querySelector<HTMLElement>(cue === 'flee' ? '.escape' : '.bag')!
  const rect = origin.getBoundingClientRect()
  const layer = document.createElement('div')
  layer.className = 'card-impact'
  layer.setAttribute('aria-hidden', 'true')
  layer.style.setProperty('--flash', color)
  const x = rect.left + rect.width / 2
  const y = source ? rect.top : rect.bottom + 55
  layer.style.left = x + 'px'
  layer.style.top = y + 'px'
  board.append(layer)

  if (source) {
    const face = source.firstElementChild!.cloneNode(false) as HTMLElement
    face.style.width = source.offsetWidth + 'px'
    face.style.height = source.offsetHeight + 'px'
    layer.append(face)
    face.animate([
      { transform: 'scale(1.04)', opacity: 1 },
      { transform: 'rotate(-7deg) scale(1.18)', filter: 'brightness(1.6)', offset: .26 },
      { transform: 'rotate(4deg) scale(1.07)', opacity: 1, offset: .57 },
      { transform: 'translateY(-22%) rotate(-9deg) scale(.68)', opacity: 0 },
    ], { duration: 440, fill: 'forwards' })
  }

  const text = document.createElement('b')
  text.textContent = label
  layer.append(text)
  const half = text.offsetWidth / 2 + 10
  text.style.left = Math.max(half - x, Math.min(0, innerWidth - half - x)) + 'px'
  const pop = text.animate([
    { transform: 'scale(.4) rotate(10deg)', opacity: 0 },
    { transform: 'scale(1.22) rotate(-7deg)', opacity: 1, offset: .15 },
    { transform: 'scale(1) rotate(3deg)', offset: .3 },
    { transform: 'translateY(-12px) rotate(-3deg)', opacity: 1, offset: .7 },
    { transform: 'translateY(-40px) scale(.86)', opacity: 0 },
  ], 850)
  pop.onfinish = pop.oncancel = () => layer.remove()

  for (let i = 0; i < 12; i++) {
    const spark = document.createElement('i')
    layer.append(spark)
    const angle = i * Math.PI / 6
    const radius = i % 2 ? 66 : 100
    spark.animate([
      { opacity: 0 },
      { opacity: 1, offset: .15 },
      { transform: `translate(${radius*Math.cos(angle)}px,${radius*.7*Math.sin(angle)}px) rotate(135deg) scale(.2)`, opacity: 0 },
    ], { duration: 510, easing: 'ease-out', fill: 'forwards' })
  }
  hud.animate([
    { transform: 'none' },
    { transform: 'scale(1.12) rotate(-3deg)', boxShadow: '0 0 24px '+color, color, offset: .25 },
    { transform: 'scale(.96) rotate(2deg)', offset: .56 },
    { transform: 'none' },
  ], { delay: 100, duration: 390 })
}
