# Setup guides and answers read aloud only

Approved by the owner on 13 December 2026 ("Both, build it").

## Intent

Players who get stuck on keys and downloads find the steps where they are. Players who don't want
anything over their game ask with a shortcut and only hear the answer.

**Non-goals:** guides for the voice models; a change to the chat window; a new version or a change to
the package in Store certification.

**Never:** silence. When an answer can't be read aloud, the window opens and says why.

## Approaches considered

1. **The existing in-game window does the work while hidden** (chosen): one conversation, one
   microphone path, and the answer is there when the window is opened next.
2. A separate hidden window for spoken questions: a second conversation and more memory.
3. Asking from the main process: the microphone and speech recognition live in a page anyway.

For the guides: our own texts in the eight language files (chosen), or links to the companies' help
pages (English only, and nothing about GameMate's own buttons).

## Design

**? guides.** A round ? beside the title of Google Gemini, OpenAI, OpenRouter, the models on this PC,
the comment writer, the kill feed reader and Ollama. It opens a small dialog: what it is, 3 to 5
numbered steps, the cost, one tip. Closed with its button or Esc. Button names in the steps come from
the buttons' own translations.

**Read answers aloud only** (`answersAloudOnly`, off): Settings → General → In-game window.

- _Voice shortcut:_ no window, the game keeps the focus. A sound when listening starts, another when
  the question was heard, a third (our call) when nothing was heard or it was stopped.
- _Typing shortcut:_ the window opens, closes on Enter, and the answer is read aloud.
- _Pressed again:_ stops the listening (what was said is sent, as today) or the reading. The voice
  shortcut also stops a question still being answered; the typing shortcut then opens the window (our
  calls).
- Errors are spoken too. The window opens when the voice isn't downloaded, can't speak the language
  or its volume is 0, when no speech model or AI is ready, or when the voice fails.
- While an answer is read, the companion's comments aren't spoken over it (our call).
- It applies to the in-game window only and goes before **Read answers aloud**.
