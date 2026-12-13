// Short, soft sounds for questions asked without the in-game window, where nothing shows that
// GameMate is listening.

export type Cue = 'listening' | 'heard' | 'stopped'

// Each sound's notes, in Hz: up for "go ahead", one for "got it", down for "stopped".
const NOTES: Record<Cue, number[]> = {
  listening: [523, 784],
  heard: [784],
  stopped: [523, 392]
}
const NOTE_SECONDS = 0.09
// Beside a voice at the same volume setting, tones sound much louder.
const LOUDNESS = 0.12

// Resolves when the sound is over, so the microphone can start after it.
export async function playCue(cue: Cue, volume: number): Promise<void> {
  const context = new AudioContext()
  try {
    const gain = context.createGain()
    gain.connect(context.destination)
    const notes = NOTES[cue]
    const start = context.currentTime
    const end = start + notes.length * NOTE_SECONDS
    // Fades in and out, so it doesn't click.
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume * LOUDNESS, start + 0.015)
    gain.gain.setValueAtTime(volume * LOUDNESS, end - 0.03)
    gain.gain.linearRampToValueAtTime(0, end)
    await new Promise<void>((resolve) => {
      notes.forEach((frequency, i) => {
        const tone = context.createOscillator()
        tone.frequency.value = frequency
        tone.connect(gain)
        tone.start(start + i * NOTE_SECONDS)
        tone.stop(start + (i + 1) * NOTE_SECONDS)
        if (i === notes.length - 1) tone.onended = () => resolve()
      })
      // Without a working sound device the tones never end.
      setTimeout(resolve, 600)
    })
  } finally {
    context.close().catch(() => {})
  }
}
