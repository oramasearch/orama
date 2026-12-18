import t from 'tap'
import { create, insert, remove, search, update } from '../src/index.js'
import type { Index } from '../src/components/index.js'
import { getInternalDocumentId } from '../src/components/internal-document-id-store.js'

t.test('string array BM25 stats are aggregated once per document', async (t) => {
  const db = create({ schema: { tags: 'string[]' } })
  const first = await insert(db, { tags: ['red apple', 'red car', 'red hat'] })
  await insert(db, { tags: ['blue sky'] })

  const index = db.data.index as Index
  const id = getInternalDocumentId(db.internalDocumentIDStore, first)
  t.equal(index.tokenOccurrences.tags.red, 1)
  t.equal(index.fieldLengths.tags[id], 4)
  t.equal(index.avgFieldLength.tags, 3)
  t.same(index.frequencies.tags[id], { red: 0.25, apple: 0.25, car: 0.25, hat: 0.25 })

  const result = await search(db, { term: 'red' })
  t.equal(result.count, 1)
  t.ok(result.hits[0].score > 0)

  await remove(db, first)
  t.equal(index.tokenOccurrences.tags.red, 0)
  t.equal(index.avgFieldLength.tags, 2)
  t.equal((await search(db, { term: 'red' })).count, 0)
  t.ok((await search(db, { term: 'blue' })).hits[0].score > 0)
})

t.test('string array ranking matches equivalent scalar fields with default tokenization', async (t) => {
  const arrays = create({ schema: { tags: 'string[]' } })
  const strings = create({ schema: { tags: 'string' } })

  for (const [id, tags] of Object.entries({
    a: ['red apple', 'red car', 'red hat'],
    b: ['blue sky', 'green apple pie tart'],
    c: ['yellow sun'],
    d: ['apple']
  })) {
    await insert(arrays, { id, tags })
    await insert(strings, { id, tags: tags.join(' ') })
  }

  for (const term of ['red', 'apple']) {
    const arrayResults = await search(arrays, { term })
    const stringResults = await search(strings, { term })
    t.same(
      arrayResults.hits.map(({ id, score }) => ({ id, score })),
      stringResults.hits.map(({ id, score }) => ({ id, score }))
    )
  }
})

t.test('empty arrays and updates keep string array statistics consistent', async (t) => {
  const db = create({ schema: { tags: 'string[]' } })
  const empty = await insert(db, { tags: [] })
  const first = await insert(db, { tags: ['red car', 'red apple'] })
  const index = db.data.index as Index
  t.equal(index.fieldLengths.tags[getInternalDocumentId(db.internalDocumentIDStore, empty)], 0)
  t.equal(index.avgFieldLength.tags, 1.5)

  await remove(db, empty)
  t.equal(index.avgFieldLength.tags, 3)
  await update(db, first, { tags: ['green apple', 'green tree'] })
  t.equal(index.avgFieldLength.tags, 3)
  t.equal(index.tokenOccurrences.tags.red, 0)
  t.equal(index.tokenOccurrences.tags.green, 1)
  t.equal((await search(db, { term: 'red' })).count, 0)
  t.equal((await search(db, { term: 'green' })).count, 1)
})

t.test('string array scoring preserves duplicate tokens when explicitly enabled', async (t) => {
  const db = create({
    schema: { tags: 'string[]' },
    components: { tokenizer: { allowDuplicates: true } }
  })
  const first = await insert(db, { tags: ['red red apple', 'red hat'] })
  const index = db.data.index as Index
  const id = getInternalDocumentId(db.internalDocumentIDStore, first)
  t.equal(index.fieldLengths.tags[id], 5)
  t.equal(index.frequencies.tags[id]?.red, 3 / 5)
  t.equal(index.tokenOccurrences.tags.red, 1)
  await remove(db, first)
  t.equal(index.tokenOccurrences.tags.red, 0)
})

t.test('exact search checks individual string array elements', async (t) => {
  const db = create({ schema: { tags: 'string[]' } })
  const first = await insert(db, { tags: ['red apple', 'blue sky'] })
  await insert(db, { tags: ['red', 'apple'] })
  await insert(db, { tags: ['Red apple'] })
  await insert(db, { tags: ['reddish apple'] })

  t.equal((await search(db, { term: 'red', exact: true })).count, 2)
  const result = await search(db, { term: 'red apple', exact: true })
  t.same(result.hits.map(({ id }) => id), [first])
})

t.test('tokenization skipped for string arrays preserves individual values', async (t) => {
  const db = create({
    schema: { tags: 'string[]' },
    components: { tokenizer: { tokenizeSkipProperties: ['tags'] } }
  })
  const first = await insert(db, { tags: ['red apple', 'blue sky', 'red apple'] })
  const index = db.data.index as Index
  const id = getInternalDocumentId(db.internalDocumentIDStore, first)
  t.same(index.frequencies.tags[id], { 'red apple': 0.5, 'blue sky': 0.5 })
  t.equal(index.tokenOccurrences.tags['red apple'], 1)
  await remove(db, first)
  t.equal(index.tokenOccurrences.tags['red apple'], 0)
})
