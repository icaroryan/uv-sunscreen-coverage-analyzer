export function isExternalDomMutation(error: Pick<Error, 'name' | 'message'>) {
  return error.name === 'NotFoundError'
    && /insertBefore|removeChild|not a child|não é filho/i.test(error.message)
}
