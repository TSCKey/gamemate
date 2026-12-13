// An AI that can't be reached right now (offline, out of quota, too slow to answer or to start).
// The next AI in line is then asked. A class, so this works whatever language the message is in.
// It keeps Error's name: the windows receive errors as "Error: message" and show the message.
export class UnreachableError extends Error {}

// Too many requests, or no credit left: asking again before `until` (a time in ms) is pointless.
export class QuotaError extends UnreachableError {
  constructor(
    readonly until: number,
    message: string
  ) {
    super(message)
  }
}
