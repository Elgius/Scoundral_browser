import test from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { checkLimits } from '../src/rateLimit.ts'

function fixture(blocked) {
  const app = new Hono()
  const calls = []
  const env = new Proxy({}, { get(_, name) {
    return { limit({ key }) {
      calls.push({ name, key })
      return { success: name !== blocked }
    } }
  } })
  app.all('*', async c => (await checkLimits(c)) ?? c.body(null, 204))
  return {
    calls,
    send(path, token, method = 'POST') {
      const headers = { 'CF-Connecting-IP': '192.0.2.1' }
      if (token) headers.cookie = 'scoudral_guest=' + token
      return app.request('/api/' + path, { method, headers }, env)
    },
  }
}

const guest = 'a'.repeat(64)
for (const [path, bucket, token, method] of [
  ['session', 'SESSION_LIMIT'], ['games', 'SESSION_LIMIT', 'invalid'],
  ['games/tutorial', 'SESSION_LIMIT'], ['games', 'START_IP_LIMIT', guest],
  ['games', 'START_LIMIT', guest], ['games/abc/actions', 'ACTION_LIMIT', guest],
  ['games/tutorial/actions', 'ACTION_LIMIT', guest], ['games/active', 'READ_LIMIT', guest, 'GET'],
  ['games/abc', 'API_LIMIT', guest, 'GET'],
]) {
  test(path + ' rejects exhausted ' + bucket, async () => {
    const { send, calls } = fixture(bucket)
    const res = await send(path, token, method)
    assert.equal(res.status, 429)
    assert.equal(res.headers.get('retry-after'), '60')
    assert.equal((await res.json()).error, 'RATE_LIMITED')
    assert.equal(calls.at(-1).name, bucket)
    assert.equal(calls[0].key, 'ip:192.0.2.1')
    assert.ok(!JSON.stringify(calls).includes(guest))
  })
}

test('action budget follows the guest across rooms, anonymous reads skip the database', async () => {
  const { calls, send } = fixture()
  for (const [id, token] of [['a', guest], ['b', guest], ['a', 'b'.repeat(64)]]) {
    assert.equal((await send('games/' + id + '/actions', token)).status, 204)
  }
  const keys = calls.filter(c => c.name === 'ACTION_LIMIT').map(c => c.key)
  assert.equal(keys[0], keys[1])
  assert.notEqual(keys[1], keys[2])
  assert.deepEqual(await (await send('games/active', null, 'GET')).json(), { game: null })
  assert.equal((await send('games/a/actions')).status, 404)
})
