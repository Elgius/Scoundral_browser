const sheets = import.meta.glob<string>('../../art/scoundral/*.webp', { eager: true, import: 'default' })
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
export const cards = (Object.keys(names) as (keyof typeof names)[]).flatMap(suit =>
  names[suit].split('|').map((name,i)=>{
    const monster = suit==='clubs'||suit==='spades'
    const row = monster ? i<5?0:i<9?1:2 : Math.floor(i/3)
    const col = monster ? i-[0,5,9][row] : i%3
    const xs = crops[suit][monster?row:0], ys = crops[suit].at(-1)!
    const x=xs[col], y=ys[row]
    const w=xs[col+1]-x-(col===xs.length-2?0:monster?18:22)
    const h=ys[row+1]-y-(row===2?0:monster?28:36)
    return {id: suit + "-" + (i+2),name,suit,monster,value:i+2,style:{
      backgroundImage:'url('+sheets['../../art/scoundral/'+suit+'.webp']+')',
      backgroundSize:(monster?1402:1024)*100/w+'% '+(monster?1122:1536)*100/h+'%',
      backgroundPosition:x*100/((monster?1402:1024)-w)+'% '+y*100/((monster?1122:1536)-h)+'%',
    }}
  }))
