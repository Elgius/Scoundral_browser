import { TutorialButton } from './TutorialButton'
import type { Game } from '../api'
import type { RefObject } from 'react'
import { FLEE_LIMIT } from './combat'
import { FIRST_SHOP, SHOP_DELAY, abilities, jokerCatalog } from './economy'

export function Rules({ dialog, back, enter }: { enter?: (game: Game) => void, dialog: RefObject<HTMLDialogElement | null>, back: string }) {
  return (
    <dialog ref={dialog} aria-label="How to play">
      <h2>How to play</h2>
      {enter && <div className="learn-intro">
        <TutorialButton enter={enter} />
        <small>Try five practice rooms with optional hints. Your place is saved automatically.</small>
      </div>}
      <p>Survive all 44 cards. Take three actions per room. Untouched cards stay for the next deal. You can flee up to {FLEE_LIMIT} times per run, even mid-room, while cards remain in the deck. Unplayed cards go to the bottom. You keep the results of actions already taken.</p>
      <p>Clubs and spades deal their rank in damage. J, Q, K and A count as 11–14. Equip a diamond to reduce damage by its value. A new weapon can strike any rank. If you strike a 7, your next strike must be against a 7 or lower. Fighting barehanded costs the full damage and keeps your weapon unchanged.</p>
      <p>Drink a heart to regain HP or store it in your bag for later. You can drink one health potion per room. Drinking from your bag also costs an action.</p>
      <p><strong>Green Series</strong> · Some monsters carry hidden poison. A green skull appears by your health when you’re poisoned. Fully block its hit to stay safe. Starting with your next action, lose 1–3 HP after each action, including fleeing. Only the strongest poison applies. Free actions and browsing the shop are safe.</p>
      <p>Drink one green antidote per room in addition to your health potion. It clears poison immediately without restoring HP. Red potions heal before poison damage. Both limits include your bag and the shop.</p>
      <p>Defeat a monster to earn its rank in gold. The Joker Shop first opens after {FIRST_SHOP} actions. Each visit adds {SHOP_DELAY} actions to the next wait. Escapes count as actions. Storing a purchase costs no action. Using it immediately closes the shop. Equipping or drinking costs one action. Gold and items reset each run.</p>
      <details>
        <summary>Special Jokers</summary>
        <p>Each visit offers 2 to 5 different cards drawn at random from weapons, potions and specials. Use a special and leave, or pay once to store it. Specials cost no actions. Removing a monster with magic gives no gold or kill points. Defeating a weakened monster awards its new rank.</p>
        {jokerCatalog.map(item => item.effect && <p key={item.effect}>
          <strong>{item.name} · {item.price ? item.price + ' gold' : 'Free'}</strong> {abilities[item.effect][1]}
        </p>)}
      </details>
      <p>Your run saves when the shop opens, after using a special Joker, when the run ends, or when you return to the menu or enter practice. Refreshing discards moves since the last save.</p>
      <h2>Scoring</h2>
      <p>Earn 10 points per rank of each monster you defeat. Spending gold keeps your points intact. Clear the dungeon for 500 extra points, plus 10 per remaining HP and 25 per unused escape.</p>
      <button onClick={()=>dialog.current?.close()}>{back}</button>
    </dialog>
  )
}
