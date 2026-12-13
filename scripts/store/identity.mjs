/* eslint-disable @typescript-eslint/explicit-function-return-type -- plain Node script */
// The Microsoft Store product identity (build/store-identity.json), checked the way Partner
// Center gives it: the names that are still missing or malformed.
export function identityProblems(id) {
  const problems = []
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(id.identityName ?? '')) problems.push('identityName')
  if (
    !/^CN=[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(id.publisher ?? '')
  ) {
    problems.push('publisher (CN=<GUID> from Partner Center)')
  }
  if (!id.publisherDisplayName) problems.push('publisherDisplayName')
  return problems
}

// Values for a package that is only installed on this PC for testing.
export const TEST_IDENTITY = {
  identityName: 'GameMate.LocalTest',
  publisher: 'CN=00000000-0000-0000-0000-000000000000'
}
