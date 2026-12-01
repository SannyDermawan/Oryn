import { describe, expect, it } from 'vitest'
import { findDuplicateKey, parseSnapshot, unionFields } from './snapshot'

describe('parseSnapshot', () => {
  it('accepts the Task #42 fixture and lists fields', () => {
    const p = parseSnapshot('[{"id":41,"completed":true},{"id":42,"completed":false}]')
    expect(p.state).toBe('valid')
    if (p.state === 'valid') expect([...p.fields.keys()]).toEqual(['id', 'completed'])
  })
  it('reports empty, invalid, nested and wrong top level', () => {
    expect(parseSnapshot('  ').state).toBe('empty')
    const bad = parseSnapshot('[\n {"id": 1,}\n]')
    expect(bad.state).toBe('invalid')
    expect(parseSnapshot('[{"a":{"b":1}}]').state).toBe('invalid')
    expect(parseSnapshot('{"a":1}').state).toBe('invalid')
  })
  it('rejects duplicate keys that JSON.parse would drop', () => {
    const p = parseSnapshot('[{"id":1,"ok":true,"id":2}]')
    expect(p.state).toBe('invalid')
    if (p.state === 'invalid') expect(p.message).toContain('Duplicate key "id"')
  })
  it('does not confuse values or nested scopes with keys', () => {
    expect(findDuplicateKey('[{"a":"a"},{"a":"b"}]')).toBeNull()
    expect(findDuplicateKey('[{"a":1,"b":"a, \\"a\\""}]')).toBeNull()
  })
  it('rejects 501 items', () => {
    expect(parseSnapshot(JSON.stringify(Array.from({ length: 501 }, () => ({ a: 1 })))).state).toBe('invalid')
  })
  it('unions field types across both sides', () => {
    const f = unionFields(parseSnapshot('[{"v":1}]'), parseSnapshot('[{"v":"1","w":null}]'))
    expect(f).toEqual([{ name: 'v', types: ['number', 'string'] }, { name: 'w', types: ['null'] }])
  })
})
