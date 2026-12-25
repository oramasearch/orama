import t from 'tap'
import { create, insert, search } from '../src/index.js'

const ranges = [{ from: 0, to: 5 }]

t.test('facets on array properties that a matching document omits', async (t) => {
  const cases = [
    { type: 'string[]', value: ['reviewed'], facet: {}, expected: { reviewed: 1 } },
    { type: 'enum[]', value: ['reviewed'], facet: {}, expected: { reviewed: 1 } },
    { type: 'boolean[]', value: [true], facet: {}, expected: { true: 1 } },
    { type: 'number[]', value: [3], facet: { ranges }, expected: { '0-5': 1 } }
  ]

  for (const { type, value, facet, expected } of cases) {
    t.test(`${type} property`, async (t) => {
      const db = create({ schema: { title: 'string', field: type } as any })
      await insert(db, { title: 'invoice', field: value } as any)
      await insert(db, { title: 'invoice' } as any)

      const results = await search(db, { term: 'invoice', facets: { field: facet } } as any)

      t.equal(results.count, 2)
      t.strictSame(results.facets!.field.values, expected)
    })

    t.test(`nested ${type} property`, async (t) => {
      const db = create({ schema: { title: 'string', meta: { field: type } } as any })
      await insert(db, { title: 'invoice', meta: { field: value } } as any)
      await insert(db, { title: 'invoice' } as any)

      const results = await search(db, { term: 'invoice', facets: { 'meta.field': facet } } as any)

      t.equal(results.count, 2)
      t.strictSame(results.facets!['meta.field'].values, expected)
    })
  }
})
