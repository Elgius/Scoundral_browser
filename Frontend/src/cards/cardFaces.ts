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

const forest = import.meta.glob<string>('../../art/green/*.webp', { eager: true, import: 'default' })
const greenNames = {
  clubs: 'Dew Slime|Moss Rat|Leaf Bat|Jade Spider|Briar Goblin|Fern Wolf|Bog Orc|Rune Golem|Marsh Troll|Thorn Minotaur|Serpent Priestess|Reed Hydra|Emerald Dragon',
  spades: 'Fen Wisp|Moss Skeleton|Spore Zombie|Bog Ghoul|Thorn Scarecrow|Mint Ghost|Carrion Fly|Forest Banshee|Vine Vampire|Fen Knight|Lichen Queen|Briar King|Verdant Reaper',
  diamonds: 'Nettle Dagger|Seed Sling|Sapling Hatchet|Willow Bow|Moss Hammer|Briar Greatsword|Viper Axe|Elder Bow|Heartwood Blade',
  hearts: 'Rose Vial|Berry Tonic|Briar Flask|Ruby Elixir',
}

function forestFace(card: typeof cards[number], antidote = false) {
  const index = card.value - 2
  const offset = { clubs: 0, spades: 13, diamonds: 26, hearts: 35 }[card.suit]
  const variant = card.suit === 'hearts' ? antidote ? 4 : Math.floor(index * 4 / 9) : index
  const sprite = offset + variant
  const sheet = forest['../../art/green/' + Math.floor(sprite / 10) + '.webp']
  return {
    ...card, green: true,
    name: antidote ? 'Antidote' : greenNames[card.suit].split('|')[variant],
    style: {
      backgroundImage: 'url(' + sheet + ')',
      backgroundSize: '500% 200%',
      backgroundPosition: (sprite % 5) * 25 + '% ' + (sprite % 10 < 5 ? 0 : 100) + '%',
    },
  }
}

// Keep stable objects for selection, including alternate art for the same heart rank.
export const greenCards = cards.map(card => forestFace(card))
export const antidotes = cards.filter(card => card.suit === 'hearts').map(card => forestFace(card, true))

// A weakened monster retains its portrait. Generated items have unique IDs
// but share the artwork of the ordinary item with the same suit and rank.
export function roomFace(card: import('../api').Face) {
  return lookupFace(card, cards)
}

export function greenRoomFace(card: import('../api').Face) {
  return lookupFace(card, card.potionType === 'antidote' ? antidotes : greenCards)
}

function lookupFace<T extends typeof cards[number]>(card: import('../api').Face, catalog: T[]) {
  const original = catalog.find(c => c.id === card.id) ??
    catalog.find(c => c.suit === card.suit && c.value === card.value)!
  return { ...original, ...card, rankOverride: card.value !== original.value ? card.value : undefined }
}
