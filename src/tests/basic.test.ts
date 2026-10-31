import { describe, it, expect } from 'vitest'

describe('vitest environment', () => {
  it('vitest is configured and running', () => {
    // Just confirm the test environment works
    expect(true).toBe(true)
  })

  it('basic assertion works', () => {
    expect(1 + 1).toBe(2)
  })
})