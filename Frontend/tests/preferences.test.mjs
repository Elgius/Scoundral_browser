import assert from 'node:assert/strict'
import test from 'node:test'

function browser(t, storage) {
  const media = Object.assign(new EventTarget(), { matches: true })
  const window = Object.assign(new EventTarget(), { matchMedia: () => media })
  for (const [name, value] of Object.entries({ window, localStorage: storage })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  return media
}

test('manual animation choice survives reload until device control is restored', async t => {
  const values = new Map()
  const media = browser(t, {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  })
  const prefs = await import('../src/cards/preferences.ts')
  assert.equal(prefs.animationsEnabled(), false)
  prefs.setAnimations(true)
  const page = await import('../src/cards/preferences.ts?reload')
  assert.equal(page.animationsEnabled(), true)
  const changes = []
  const unsubscribe = page.subscribeMotion(() => changes.push(page.animationsEnabled()))
  page.setAnimations(false)
  media.matches = false
  media.dispatchEvent(new Event('change'))
  page.setAnimations()
  assert.deepEqual(changes, [false, false, true])
  assert.equal(values.size, 0)
  unsubscribe()
  media.dispatchEvent(new Event('change'))
  assert.equal(changes.length, 3)
})

test('blocked storage still allows a manual choice for the current page', async t => {
  const blocked = () => { throw new Error('Storage disabled') }
  browser(t, { getItem: blocked, setItem: blocked, removeItem: blocked })
  const prefs = await import('../src/cards/preferences.ts?private')
  prefs.setAnimations(true)
  assert.equal(prefs.animationsEnabled(), true)
  prefs.setAnimations()
  assert.equal(prefs.animationsEnabled(), false)
})
