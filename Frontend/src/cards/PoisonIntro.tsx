import { useState } from 'react'
import { CardArt } from './CardArt'
import { greenRoomFace } from './cardFaces'
import { afterPoison } from './engine'
import { Icon } from './Icon'
import './poisonIntro.css'

const spider = greenRoomFace({ id: 'clubs-5', suit: 'clubs', value: 5, monster: true, poison: 2 })
const bow = greenRoomFace({ id: 'diamonds-5', suit: 'diamonds', value: 5, monster: false })
const antidote = greenRoomFace({ id: 'hearts-2', suit: 'hearts', value: 2, monster: false, potionType: 'antidote' })
const health = greenRoomFace({ id: 'hearts-4', suit: 'hearts', value: 4, monster: false, potionType: 'health' })

export function PoisonIntro({ onContinue }: { onContinue: () => void }) {
  const [block, setBlock] = useState(false)
  const hit = block ? 20 : 20 - spider.value
  const next = block ? hit : afterPoison(hit, spider.poison)
  return <main className="dungeon poison-intro" aria-labelledby="poison-title" tabIndex={0}>
    <div className="poison-lesson">
      <header>
        <small>Green Series</small>
        <h1 id="poison-title">Watch for poison</h1>
        <p>Any monster could poison you. You’ll only find out after a hit. A green skull then shows how much you’ll lose each action, from 1 to 3 HP.</p>
      </header>

      <section className="poison-example" aria-label="Example fight">
        <div className="poison-pair" aria-hidden="true">
          <CardArt card={spider}/><CardArt card={bow}/>
        </div>
        <div>
          <h2>Try both attacks</h2>
          <div className="poison-options" role="group" aria-label="Example attack">
            <button aria-pressed={!block} onClick={() => setBlock(false)}>Bare hands</button>
            <button aria-pressed={block} onClick={() => setBlock(true)}>Strike with bow</button>
          </div>
          <div aria-live="polite" aria-atomic="true">
            <div className="poison-timeline">
              {[['Start', 20], ['After hit', hit], ['After fleeing', next]].map(([label, hp]) =>
                <div key={label}><small>{label}</small><strong><Icon name="heart"/> {hp} HP</strong></div>)}
            </div>
            <p>{block ? 'The bow blocks all 5 damage. A fully blocked hit can’t poison you.'
              : 'The spider hits for 5. Poison starts on your next action, so fleeing costs 2 more HP.'}</p>
          </div>
        </div>
      </section>

      <p>Poison follows you into new rooms, even when you flee. Only the strongest dose counts. Free actions like browsing the shop cost no HP.</p>

      <section className="poison-remedies" aria-label="Potions">
        <div><CardArt card={antidote}/><div><h2>Green antidote</h2>
          <p>Clears poison before it hurts you this turn. Restores no HP.</p></div></div>
        <div><CardArt card={health}/><div><h2>Red health potion</h2>
          <p>Restores HP first. Poison still deals damage afterward.</p></div></div>
      </section>
      <p>Each room, you can drink <strong>one of each</strong>, including potions from your bag or the shop.</p>
      <button className="poison-continue" onClick={onContinue}>Continue to Jokers →</button>
    </div>
  </main>
}
