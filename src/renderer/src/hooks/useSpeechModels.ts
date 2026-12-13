import { useEffect, useState } from 'react'
import type { SpeechModelStatus } from '../../../preload/index.d'

// The speech and voice models with their downloads, kept up to date. Empty until they are known.
export function useSpeechModels(): SpeechModelStatus[] {
  const [models, setModels] = useState<SpeechModelStatus[]>([])
  useEffect(() => {
    window.api.voice.models().then(setModels)
    return window.api.voice.onModels(setModels)
  }, [])
  return models
}
