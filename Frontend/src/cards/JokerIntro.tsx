import { useState, type CSSProperties } from 'react'
import dealer from '../../art/jokers/dealer.webp'
import { abilities, prices, type Effect } from './economy'
import { artwork } from './jokerFace'
import { useAnimations } from './preferences'
import './jokerIntro.css'

const lineup = ['TIME_THIEF', 'TRICKSTER', 'ORACLE', 'MIRROR_MAGE', 'BLACKSMITH', 'IMPOSTOR'] as const

export function JokerIntro({ onContinue }: { onContinue: () => void }) {
  const animations = useAnimations()
  const [selected, select] = useState<Effect>()
  return <main className="dungeon joker-intro" data-animations={animations} aria-labelledby="joker-intro-title">
    <h1 id="joker-intro-title">These are your Joker cards</h1>
    <img className="joker-dealer" src={dealer} fetchPriority="high"
      alt="A purple jester holds out both hands." width="1536" height="1024"/>
    <div className="joker-lineup" role="group" aria-label="Joker cards">
      {lineup.map((effect, index) => {
        const [name, description] = abilities[effect]
        return <button key={effect} style={{ '--deal-index': index } as CSSProperties}
          aria-pressed={selected === effect} aria-label={name} title={description}
          onPointerEnter={event => { if (event.pointerType === 'mouse') select(effect) }}
          onFocus={() => select(effect)} onClick={() => select(effect)}>
          <img src={artwork[effect]} alt=""/>
          {name}
        </button>
      })}
    </div>
    <p role="status">{selected
      ? <><strong>{prices[selected]} gold</strong> · {abilities[selected][1]}</>
      : 'Select a Joker to see its ability.'}</p>
    <button className="joker-enter" onClick={onContinue}>Enter dungeon</button>
  </main>
}
