import { Shop } from './Shop'
import { advanceRun, SHOP_INTERVAL } from './economy'
import { feedback } from "./feedback"
import { equip, fight, flee, FLEE_LIMIT, weaponWarning } from "./combat"
import { useEffect, useRef, useState } from 'react'
import '@fontsource/jersey-10/latin-400.css'
import { Icon } from './Icon'
import { Mist } from './Mist'
import './cards.css'

import { tiltCard, resetTilt } from './tilt'

const sheets = import.meta.glob<string>('../../art/scoundral/*.png', { eager: true, import: 'default' })
const names = {
  hearts: 'Medicine Vial|Herbal Tonic|Healing Potion|Crimson Flask|Restoration Draught|Enchanted Elixir|Phoenix Tears|Divine Nectar|Elixir of Life',
  diamonds: "Rusty Dagger|Hunter’s Sling|Iron Hatchet|Ranger’s Bow|War Hammer|Paladin’s Greatsword|Infernal Greataxe|Artemis’ Bow|Excalibur",
  clubs: 'Green Slime|Giant Rat|Cave Bat|Venomous Spider|Goblin Rogue|Dire Wolf|Orc Warrior|Stone Golem|Mountain Troll|Minotaur|Medusa|Three-Headed Hydra|Ancient Dragon',
  spades: 'Lost Soul|Skeleton|Zombie|Ghoul|Cursed Scarecrow|Ghost|Gargoyle|Banshee|Vampire|Death Knight|Lich Queen|Demon King|Grim Reaper',
}
// Source rectangles follow the staggered rows in each illustrated sheet.
const crops = {
  hearts: [[29,353,683,998],[24,506,995,1512]],
  diamonds: [[32,358,686,993],[30,498,985,1490]],
  clubs: [[76,329,584,838,1092,1330],[132,417,708,997,1272],[74,388,708,1029,1328],[19,374,738,1101]],
  spades: [[73,330,586,840,1093,1330],[113,402,705,1001,1290],[71,380,696,1024,1334],[26,372,720,1091]],
}
const cards = (Object.keys(names) as (keyof typeof names)[]).flatMap(suit =>
  names[suit].split('|').map((name,i)=>{
    const monster = suit==='clubs'||suit==='spades'
    const row = monster ? i<5?0:i<9?1:2 : Math.floor(i/3)
    const col = monster ? i-[0,5,9][row] : i%3
    const xs = crops[suit][monster?row:0], ys = crops[suit].at(-1)!
    const x=xs[col], y=ys[row]
    const w=xs[col+1]-x-(col===xs.length-2?0:monster?18:22)
    const h=ys[row+1]-y-(row===2?0:monster?28:36)
    return {name,suit,monster,value:i+2,style:{
      backgroundImage:'url('+sheets['../../art/scoundral/'+suit+'.png']+')',
      backgroundSize:(monster?1402:1024)*100/w+'% '+(monster?1122:1536)*100/h+'%',
      backgroundPosition:x*100/((monster?1402:1024)-w)+'% '+y*100/((monster?1122:1536)-h)+'%',
    }}
  }))
type Card = typeof cards[number]
function opening(){
  const deck = [...cards]
  for(let i=deck.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    ;[deck[i],deck[j]]=[deck[j],deck[i]]
  }
  const first = deck.splice(0, 4)
  return {gold:0,actions:0,shopping:false,room:first,dealt:first,deck,hp:20,...equip(0),bag:[] as Card[],drank:false,turn:0,round:1,escapes:FLEE_LIMIT}
}

export default function Cards(){
  const [game,setGame]=useState(opening)
  const {room,deck,hp,weapon,limit,bag,drank,turn,round}=game
  const [selected,select]=useState<Card>()
  const inventory = useRef<HTMLDialogElement>(null)
  const [sound,setSound]=useState(true)
  const audio=useRef<AudioContext|null>(null)
  const board = useRef<HTMLElement>(null)
  const rules=useRef<HTMLDialogElement>(null)
  const escapeDialog = useRef<HTMLDialogElement>(null)
  const downgrade = useRef<HTMLDialogElement>(null)
  const victory = hp > 0 && !room.length && !deck.length
  const over = hp <= 0 || victory
  const gameOver = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (over) gameOver.current?.showModal()
  }, [over])

  function restart() {
    gameOver.current?.close()
    setGame(opening())
  }
  const [replacement, setReplacement] = useState<{card: Card, price: number}>()
  function equipCard(card: Card, price = 0) {
    if (weaponWarning(game, card.value)) {
      setReplacement({card, price})
      downgrade.current?.showModal()
    } else act('Equip', card, price)
  }
  useEffect(()=>{
    const old=document.title
    document.title='Scoundral'
    return ()=>{document.title=old; void audio.current?.close(); audio.current=null}
  },[])
  function ping(freq=480){
    if(!sound || !window.AudioContext)return
    const ctx=audio.current??=new AudioContext()
    const osc=ctx.createOscillator(),gain=ctx.createGain()
    osc.type='triangle'
    osc.frequency.value=freq
    gain.gain.value=.09
    gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.14)
    osc.connect(gain).connect(ctx.destination)
    osc.start();osc.stop(ctx.currentTime+.15)
  }
  function clear(){select(undefined)}
  function act(action:'Flee'|'Drink'|'Store'|'Equip'|'Strike'|'Punch',card=selected, price=0){
    if (over || price > game.gold || (action === 'Drink' && drank)) return
    const next={...game,turn:turn+1}
    if(action==='Flee'){
      const result = flee(game)
      if (!result || over) return
      Object.assign(next, result)
      next.dealt = next.room
    } else if(card){
      next.bag=bag.filter(c=>c!==card)
      next.room=room.filter(c=>c!==card)
      const v=card.value
      switch(action){
        case 'Drink': next.hp=Math.min(20,hp+v);next.drank=true;break
        case 'Store': next.bag=[...bag,card];break
        case "Equip": Object.assign(next, equip(v)); break
        case "Strike":
        case "Punch": {
          const result = fight(game, v, action)
          if (!result) return
          Object.assign(next, result)
          break
        }
      }
    }
    if(next.hp>0 && next.turn===3 && action!=="Flee" && (next.room.length || next.deck.length)){
      const count=4-next.room.length
      next.dealt=next.deck.slice(0,count)
      next.room=[...next.room,...next.dealt]
      next.deck=next.deck.slice(count)
    }
    if (next.hp > 0 && next.room.length && (next.turn === 3 || action === "Flee")) {
      next.round++
      next.turn = 0
      next.drank = false
    }
    const reward = (action === 'Strike' || action === 'Punch') && card && next.hp > 0 ? card.value : 0
    Object.assign(next, advanceRun(game, reward, next.hp <= 0 || !next.room.length))
    next.gold -= price
    const index = card ? room.indexOf(card) : -1
    const delta = next.hp - hp
    if (board.current) {
      const show = feedback.bind(null, board.current, action === "Flee" ? -1 : index)
      switch (action) {
        case "Drink": show("heal", delta ? `+${delta} HP` : "Full HP"); break
        case "Store": show("store", "Stored!"); break
        case "Equip": show("equip", `Equipped ${next.weapon}`); break
        case "Flee": show("flee", "Escaped!"); break
        default: {
          const result = delta ? `−${-delta} HP` : 'Blocked!'
          show(delta ? 'damage' : 'block', reward ? `${result} · +${reward} Gold` : result)
        }
      }
    }
    ping(next.hp<hp?130:720)
    clear();setGame(next)
  }
  return <main ref={board} className="dungeon" onKeyDown={e=>{if(e.key==='Escape')clear()}}>
    <Mist/>
    <output className="gold"><Icon name="coin"/>{game.gold} Gold</output>
    {game.shopping && <Shop gold={game.gold} hp={hp} drank={drank}
      onClose={() => setGame(current => ({...current, shopping:false}))}
      onBuy={(item, store) => {
        if (item.price > game.gold) return
        if (store) {
          ping(720)
          setGame({...game, gold:game.gold-item.price, bag:[...bag,item]})
        } else if (item.suit === 'diamonds') equipCard(item, item.price)
        else act('Drink', item, item.price)
      }}/>}
    <aside className="utilities">
      <button aria-label="Sound" aria-pressed={sound} onClick={()=>setSound(!sound)}><Icon name="sound"/></button>
      <button aria-label="How to play" onClick={()=>rules.current?.showModal()}>?</button>
    </aside>
    <header className="hud">
      <div className="flame"><Icon name="torch"/></div>
      <div className="health"><Icon name="heart"/><span>{Math.max(0,hp)}/20</span><div className="meter"><div style={{width:Math.max(0,hp)*5+'%'}}/></div></div>
      <div className="weapon"><Icon name="sword"/>{weapon || "Unarmed"}
        {weapon > 0 && <small className="attack-limit" aria-label={limit === Infinity ? "Any rank" : "Maximum monster rank " + limit}>
          <Icon name="lock"/>{limit === Infinity ? "Any rank" : "Wear " + limit}
        </small>}
      </div>
      <div><Icon name="deck"/>Deck {deck.length}</div>
      <button className="escape" disabled={over || !deck.length || !game.escapes}
        aria-label={`Flee, ${game.escapes} of ${FLEE_LIMIT} escapes left`}
        onClick={() => escapeDialog.current?.showModal()}>
        <Icon name="boot"/>Flee {game.escapes}/{FLEE_LIMIT}
      </button>
      <div aria-label={turn+' of 3 actions'}>{[1,2,3].map(i=><i key={i} className={turn>=i?'lit':''}/>)}</div>
      <button className="bag" aria-label={'Bag, items '+bag.length} aria-haspopup="dialog"
        disabled={over} onClick={()=>inventory.current?.showModal()}><Icon name="potion"/>{bag.length}</button>
      <div className="flame"><Icon name="torch"/></div>
    </header>
    <section className="encounter">
      <h1>Room {String(round).padStart(2,'0')}</h1>
      <div className="hand">{room.map(c=><button data-blocked={c.monster && c.value > limit} key={c.name} style={{animationDelay: ((round === 1 ? 1350 : 0) + Math.max(0, game.dealt.indexOf(c)) * 300) + "ms"}} aria-label={c.name+', '+c.value+' of '+c.suit} aria-pressed={selected===c} disabled={over}
        onPointerEnter={tiltCard} onPointerMove={tiltCard}
        onPointerLeave={resetTilt} onPointerCancel={resetTilt}
        onClick={()=>{ping();select(selected===c?undefined:c)}}><span style={c.style}/></button>)}</div>
      <footer aria-live="polite">
        {over?<>{hp<=0?'You fell in the dungeon':'Dungeon cleared'} <button onClick={restart}>Play again</button></>:
        selected?<><strong>{selected.name}</strong>
          {selected.monster?<>
            {weapon > 0 && <button disabled={selected.value > limit} onClick={()=>act("Strike")}>
              {selected.value > limit ? "Limit " + limit + " exceeded" : "Strike −" + Math.max(0,selected.value-weapon) + " HP"}
            </button>}
            <button onClick={()=>act("Punch")}>Bare hands −{selected.value} HP</button></>:
          selected.suit==='diamonds'?<button onClick={()=>equipCard(selected)}>Equip</button>:<>
            <button disabled={drank} onClick={()=>act('Drink')}>Drink +{Math.min(20-hp,selected.value)} HP</button><button onClick={()=>act('Store')}>Store</button></>}
        </>:<span>Choose a card</span>}
      </footer>
    </section>
    <dialog ref={gameOver} className={victory ? 'game-over victory' : 'game-over'}
      aria-labelledby="result-title" aria-describedby="result-detail">
      {victory ?
      <svg aria-hidden="true" viewBox="0 0 16 16" shapeRendering="crispEdges">
        <path fill="#db7818" d="M0 3h3V1h10v2h3v5h-2v2h-3v1H9v2h3v2H4v-2h3v-2H5v-1H2V8H0zm1 2v2h1v1h2V5zm11 0v3h2V7h1V5z" fillRule="evenodd"/>
        <path fill="#ffcd43" d="M3 1h10v6h-1v2h-2v1H6V9H4V7H3zm2 12h6v1H5z"/>
        <path fill="#fff5ac" d="M3 1h10v1H3zm1 2h1v4H4z"/>
        <path fill="#a32867" d="M7 3h2v1h1v3H9v1H7V7H6V4h1z"/>
      </svg> :
      <svg aria-hidden="true" viewBox="0 0 16 16" shapeRendering="crispEdges">
        <path fill="#c389bb" d="M4 2h8v1h2v2h1v6h-2v1h-1v3H4v-3H3v-1H1V5h1V3h2z"/>
        <path fill="#fff0cd" d="M4 1h8v1h2v2h1v5h-2v2h-1v2H4v-2H3V9H1V4h1V2h2z"/>
        <path fill="#310e2e" d="M3 5h3v1h1v3H3zm10 0h-3v1H9v3h4zM7 10h2v1H7zm-1 2h1v3H6zm3 0h1v3H9z"/>
        <path fill="#ff3659" d="M5 7h1v1H5zm5 0h1v1h-1z"/>
      </svg>}
      <h2 id="result-title">{victory ? 'Victory!' : 'Game Over'}</h2>
      <p id="result-detail">{victory
        ? <>You cleared the dungeon!<br/>Would you like to play again?</>
        : <>You fell in Room {String(round).padStart(2, '0')}.<br/>Would you like to restart?</>}</p>
      <div className="buy">
        <button onClick={restart}>{victory ? 'Play again' : 'Restart'}</button>
        <button onClick={() => gameOver.current?.close()}>Not now</button>
      </div>
    </dialog>
    <dialog ref={inventory} className="potions" closedby="any" aria-labelledby="potions-title"
      aria-describedby="potions-hint" onKeyDown={e => e.stopPropagation()}>
      <header>
        <h2 id="potions-title">Item bag</h2>
        <button aria-label="Close bag" onClick={() => inventory.current?.close()}>×</button>
      </header>
      <p id="potions-hint">{!bag.length ? 'Store hearts or Joker cards here.'
        : drank ? 'You can drink again next room.'
        : hp === 20 ? 'Full HP. Drinking still costs 1 action.'
        : 'Choose a card to use for 1 action.'}</p>
      {bag.length > 0 && <div className="potion-cards">
        {bag.map((card, i) => {
          const isWeapon = card.suit === 'diamonds'
          const heal = Math.min(20 - hp, card.value)
          return <button key={card.name+i} disabled={!isWeapon && drank}
            aria-label={isWeapon ? `Equip ${card.name}, ${card.value} attack` : `Drink ${card.name}, ${card.value} of hearts, restore ${heal} HP`}
            onClick={() => {
              inventory.current?.close()
              if (isWeapon) equipCard(card)
              else act('Drink', card)
            }}>
            <span style={card.style}/>
            {isWeapon ? card.value + " ATK" : "+" + heal + " HP"}
          </button>
        })}
      </div>}
    </dialog>
    <dialog ref={escapeDialog} aria-labelledby="escape-title" aria-describedby="escape-detail"
      onKeyDown={e => e.stopPropagation()}>
      <h2 id="escape-title">Flee this room?</h2>
      <p id="escape-detail">You can flee up to {FLEE_LIMIT} times per run. {game.escapes === 1
        ? 'This is your last escape.'
        : `You’ll have ${Math.max(0, game.escapes - 1)} left after this.`} Unplayed cards go to the bottom of the deck. Previous actions still count.</p>
      <div className="dialog-choice">
        <button onClick={() => escapeDialog.current?.close()}>Stay</button>
        <button onClick={() => {
          escapeDialog.current?.close()
          act('Flee')
        }}>Flee</button>
      </div>
    </dialog>
    <dialog ref={downgrade} aria-labelledby="downgrade-title" aria-describedby="downgrade-detail"
      onKeyDown={e => e.stopPropagation()}>
      <h2 id="downgrade-title">Replace your weapon?</h2>
      <p id="downgrade-detail">{replacement?.card.name} has power {replacement?.card.value}. {replacement && weaponWarning(game, replacement.card.value)} Equipping it discards your current weapon and resets wear.</p>
      <div className="dialog-choice">
        <button onClick={() => downgrade.current?.close()}>No</button>
        <button onClick={() => {
          downgrade.current?.close()
          if (replacement) act('Equip', replacement.card, replacement.price)
        }}>Yes</button>
      </div>
    </dialog>
    <dialog ref={rules}>
      <h2>How to play</h2>
      <p>Survive all 44 cards. Take three actions per room. Untouched cards stay for the next deal. You can flee up to {FLEE_LIMIT} times per run, even mid-room, while cards remain in the deck. Unplayed cards go to the bottom. You keep the results of actions already taken.</p>
      <p>Clubs and spades deal their rank in damage. J, Q, K and A count as 11–14. Equip a diamond to reduce damage by its value. A fresh weapon can strike any rank. Each strike sets the wear limit to that monster’s rank. You can then hit that rank or lower. Barehanded fights leave the limit unchanged.</p>
      <p>Drink a heart or store it for later. You can drink once per room. Drinking from your bag also costs an action.</p>
      <p>Defeat a monster to earn its rank in gold. The Joker Shop opens every {SHOP_INTERVAL} actions, including escapes. Storing a purchase costs no action. Using it immediately closes the shop. Equipping or drinking costs one action. Gold and items reset each run.</p>
      <button onClick={()=>rules.current?.close()}>Back to room</button>
    </dialog>
  </main>
}
