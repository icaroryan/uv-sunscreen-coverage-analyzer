import { describe, expect, it } from 'vitest'
import { isExternalDomMutation } from './interfaceErrors'

describe('interface error classification', () => {
  it('recognizes an English insertBefore DOM mutation failure', () => {
    expect(isExternalDomMutation({
      name: 'NotFoundError',
      message: "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
    })).toBe(true)
  })

  it('recognizes the Portuguese browser diagnostic', () => {
    expect(isExternalDomMutation({
      name: 'NotFoundError',
      message: "Falha ao executar 'insertBefore' em 'Node': O nó anterior ao qual o novo nó deve ser inserido não é filho deste nó.",
    })).toBe(true)
  })

  it('does not misclassify ordinary application exceptions', () => {
    expect(isExternalDomMutation({ name: 'TypeError', message: 'Cannot read properties of undefined' })).toBe(false)
  })
})
