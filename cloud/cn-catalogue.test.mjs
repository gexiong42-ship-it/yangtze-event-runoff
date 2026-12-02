import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('authorized CN changes are read from the active catalogue', async () => {
  const code = await readFile(new URL('./dist/server/index.js', import.meta.url))
  const { default: worker } = await import('data:text/javascript;base64,' + code.toString('base64'))
  const catalogues = new Map([
    ['catalogue.json', { cnParameters: [] }],
    ['v2.0/catalogue.json', { cnParameters: [{ land_code: 1, soil: 'A', cn: 67 }] }],
  ])
  const BUCKET = {
    async get(key) {
      return catalogues.has(key) ? { etag: 'current', json: async () => structuredClone(catalogues.get(key)) } : null
    },
    async put(key, contents, options) {
      assert.equal(options.onlyIf.etagMatches, 'current')
      catalogues.set(key, JSON.parse(contents))
      return { etag: 'new' }
    },
  }
  const write = token => new Request('https://example.com/api/cn', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
    body: JSON.stringify([{ landCode: 1, soil: 'A', cn: 72, source: 'test', conditions: 'test' }]),
  })
  const env = { BUCKET, ADMIN_WRITE_TOKEN: 'local-test' }
  assert.equal((await worker.fetch(write('invalid'), env)).status, 403)
  assert.equal((await worker.fetch(write('local-test'), env)).status, 200)
  const result = await worker.fetch(new Request('https://example.com/api/landuse'), env)
  assert.equal(result.status, 200)
  assert.equal((await result.json()).cnParameters[0].cn, 72)
  assert.deepEqual(catalogues.get('catalogue.json').cnParameters, [])
})
