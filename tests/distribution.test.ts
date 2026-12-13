import { describe, expect, it } from 'vitest'
import { distributionOf } from '../src/main/system/distribution'

describe('how GameMate was installed', () => {
  it('tells the Microsoft Store package, the GitHub installer and a copy run from source apart', () => {
    expect(distributionOf({ packaged: true, windowsStore: true })).toBe('store')
    expect(distributionOf({ packaged: true, windowsStore: false })).toBe('installer')
    expect(distributionOf({ packaged: false, windowsStore: false })).toBe('source')
  })
})
