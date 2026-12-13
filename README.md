<p align="center">
  <img src="docs/logo.png" alt="GameMate" width="360">
</p>

# GameMate

**Your local AI gaming companion.**

GameMate is a Windows desktop app that puts an AI assistant beside you while you play. Press **Alt + Space** in the middle of a game, type your question, and get an answer without leaving the game. It recognizes the game you're playing, can look at your screen so you don't have to describe what you're seeing, reads your game's wiki and official patch notes when it isn't sure, knows the real Minecraft crafting recipes, and reads the mods in your modpack itself, and if you like, it can watch your game and speak up when something important happens. You can even ask out loud and hear the answer.

By default everything runs **on your own computer**. GameMate comes with its own AI engine: download a model once from inside the app and it answers right on your PC, so your questions, screenshots and conversations stay there, there are no subscription or per-question fees, and it keeps working without an internet connection. Already use [Ollama](https://ollama.com)? GameMate can use your Ollama models instead. If you want smarter answers, you can switch on an online AI (Google Gemini, OpenAI or OpenRouter) with your own API key, and let GameMate look things up on your game's wiki.

## Features

- **Ask without leaving your game.** Press **Alt + Space** and a small window appears on top of your game. Type a question, read the answer, and press **Esc** to get back to playing.
- **All your games.** Click **Scan for games** and GameMate finds what you installed with Steam, Epic Games, Battle.net and Riot (VALORANT, Overwatch, Marvel Rivals, and so on), plus each game's wiki. Minecraft works out of the box. You can also add any game that's running.
- **Knows your modpack.** GameMate reads your CurseForge modpacks (and the pack that's running in other launchers), and the files of the mods in it: their items, recipes, rituals, machines, multiblocks and guide books, and the pack's own quests, characters and places. Ask "How do I do the Afrit Crystallizer ritual?" or "Who is the Echo of the Machinist?" and the answer comes from the mods you actually have, names the mod and its version, and says when your pack changes a recipe.
- **Real Minecraft recipes.** Ask "How do I craft a bookshelf?" and GameMate looks up the actual recipe and shows it as a crafting grid, instead of guessing. It uses the newest Minecraft, or your modpack's version.
- **Always-on companion (optional).** Turn on Commentary mode and GameMate watches your game, reacting like a friend beside you: kills and deaths it can see on screen, rounds won and lost, objectives, danger and great finds. You decide how chatty it is and how it sounds.
- **Talk to it.** Press **Alt + V** and ask your question out loud, in your language. GameMate can read its answers and comments aloud, too. Speech recognition and the voice both run on your PC.
- **Just listen, if you like.** Turn on **Read answers aloud only** and nothing covers your game: ask with the shortcut and hear the answer.
- **Ask about your screen.** Attach a screenshot of your game window or your whole screen and ask "What is this creature?" or "What should I do next?". GameMate picks your Minecraft window automatically when it's open.
- **Download and play.** No other installs: GameMate downloads its AI with one click the first time you open it. Choose from three models, from fast to best, or use your Ollama models.
- **Nothing left running.** GameMate's AI starts when you ask something, frees your graphics card and memory 30 seconds after you last used it (you can choose a longer wait), and stops completely when GameMate quits.
- **Chat window.** A full chat window for longer conversations.
- **Runs in the background.** Closing the window keeps GameMate in the system tray, ready for **Alt + Space**.
- **Looks things up.** Turn on lookups and GameMate reads your game's wiki (for example [minecraft.wiki](https://minecraft.wiki), the Terraria Wiki or Eldenpedia) for bosses, items, places and mechanics, and links to the page it used.
- **Knows the latest patch.** With lookups on, GameMate also reads your game's official patch notes and news (the studio's own site and its Steam announcements), next to the wiki and the web search. Ask "What changed in the latest patch?" and the answer names the patch and its date, marked **Official**, and says so when the newest notes are old or when it couldn't find any.
- **Shows pictures.** With lookups on, answers come with pictures from the wiki: ask for a map ("map of the Forgotten Crossroads") and you get the area map, ask about a boss or item and you see it, and Minecraft recipe cards show the real game icons and the crafted item.
- **Local or cloud, your choice.** Use the local model for everything, or Gemini, OpenAI or OpenRouter for questions, the companion, or both.
- **Speaks your language.** GameMate comes in English, German, French, Arabic, Spanish, Portuguese (Brazil), Italian and Hindi, and the AI answers in the language you ask in. With a natural voice downloaded, it reads its answers aloud: Kokoro in English, Spanish, French, Italian and Portuguese, and Supertonic in all of them. Arabic is shown right to left.
- **Private by default.** No accounts, nothing uploaded, unless you choose an online AI or online lookups.

## Requirements

- Windows 10 or 11
- A graphics card is recommended for fast answers, especially while a game is running. NVIDIA, AMD and Intel cards all work, and GameMate picks your dedicated card automatically. Without one, GameMate uses the processor, which is slower.
- 2 to 7 GB of free disk space for the AI model, depending on which one you choose.

## Getting started

1. **Install GameMate.** Download the latest installer from the [Releases](https://github.com/TSCKey/gamemate/releases) page and run it.
2. **Open GameMate**, choose your language, and click **Download Qwen3.5 2B (1.9 GB)**. You only do this once. After that, GameMate's AI works offline. Right after you accept the Terms, GameMate also offers its recommended features (finding games, online lookups, voice, a natural voice, screenshots, and keeping GameMate in the tray) to turn on in one go; you can skip this and change them later in **⚙ Settings**.
3. **Start asking questions.**

Already use Ollama? Click **I use Ollama** instead, or switch any time in **⚙ Settings → Models**.

## Using GameMate

### In-game: Alt + Space

1. While playing, press **Alt + Space**. A small GameMate window appears on top of your game.
2. Type your question and press **Enter**.
3. Press **Esc** (or **Alt + Space** again) to hide it and keep playing.

- When the **📷** button is lit, GameMate includes a screenshot of your screen, taken at the moment you pressed **Alt + Space**. Click **📷** to turn this on or off. GameMate's own window never appears in the screenshot.
- Asked the wrong thing, or the answer is taking too long? Click **■** while GameMate is answering. It stops, and your question goes back into the box so you can fix it.
- Follow-up questions continue the same conversation. Click **✕** to start a new one. The conversation starts fresh by itself if you haven't used GameMate for 10 minutes.
- Drag the 🎮 icon to move the window.
- Don't want a window over your game? Turn on **Read answers aloud only** in **⚙ Settings → General**. With the voice shortcut (**Alt + V**) you hear a sound, ask, and hear the answer; no window opens. With **Alt + Space** the window closes when you press **Enter**, and the answer is read aloud. Press either shortcut again to stop the reading. The next time you open the window within 10 minutes, the answer is there with its sources and pictures. It needs a downloaded voice (**⚙ Settings → Voice**); when GameMate can't read aloud, the window opens and says why.
- Prefer other keys? Click **Change** next to **Shortcut** (or **Voice shortcut**) in **⚙ Settings → General** and press the keys you want, for example **Ctrl + Shift + G** or **F9**. Shortcuts need Alt, the Windows key or Ctrl + Shift (or be an F key), so they don't get in the way of typing in other apps.
- For the window to appear over your game, set the game to **windowed** or **borderless/windowed fullscreen**. Windows doesn't let other apps draw over exclusive fullscreen.

### Games and modpacks

GameMate always helps with one game, shown at the top of the chat window (for example **VALORANT ▾**). Click it to switch games. Minecraft is always there; your other games come from a scan.

1. Open **⚙ Settings → Games**. GameMate explains what it would look at; tick **Allow GameMate to look for games on this PC** and click **Allow and scan for games**. Nothing on your PC is looked at before that.
2. GameMate reads the game lists of Steam, Epic Games, Battle.net and Riot, and finds a wiki for each game on wiki.gg or Fandom (only the game's name is sent). When a game has several, it picks the liveliest one: the most active editors, then the most pages. Click **Scan for games** again after installing a game.
3. To use a different wiki, click **Other wikis** next to the game to pick one of the wikis GameMate found, with their size, or **Change** to paste any wiki's address. A wiki you choose stays when you scan again. Some wikis block apps like GameMate; those can't be used. Games no launcher knows can be added with **Add a game that's running…**.

- **Follow the game I'm playing** (on once you allow detection): when you press **Alt + Space**, or while the companion is watching, GameMate switches to the game in front by itself.
- **Minecraft modpacks:** GameMate lists the modpacks you installed with CurseForge. Choose one, or leave **Detect the one I'm playing** to use the pack that's running, from any launcher. Answers then know which mods you have, and with lookups on, the AI can read what a mod does on Modrinth.
- **Answers from your mods' own files:** with **Read my mods for exact answers** on (the default, in **⚙ Settings → Games**), GameMate reads the names, recipes, rituals and machine processes, advancements, multiblocks and guide-book pages inside the pack's mod files, and what the pack itself adds (FTB Quests, the characters, places and items it defines, its texts and guide pages), in the background while the pack is in use. A big pack takes under a minute the first time and about a second after an update. Questions about anything in your pack are then answered from what's installed, exact for your versions: recipes with their ingredients, a ritual with its pentacle's blocks, the mod's guide-book page. The source is marked **Your modpack** with the mod's name and version, or with the kind of pack file it came from ("your pack's quest files"), and links to the mod's wiki or page when there is one. Misspelled names are fine: ask about the "echo of mechanist" and GameMate says which name it thinks you mean, then answers. When it finds nothing, it says where it looked and what to try next. If your pack changes recipes with KubeJS, CraftTweaker or datapacks, the answer says so (scripts are only read, never run). When the files only name something without saying how to get or do it, the answer says that plainly instead of guessing. **Read again** reads the files now, and **Forget what was read** removes them.
- **Competitive games** (VALORANT, Overwatch, Marvel Rivals and others) are marked as such: check the game's rules before using the companion during ranked matches.
- **Turn off** under **Stop looking for games** turns detection off and forgets every game GameMate found.

### Always-on companion

Click the companion mode at the top of the chat window (for example **On-demand ▾**) to choose how much GameMate watches and talks on its own. **⚙ Settings → Companion** has the same choices plus the log:

| Mode                    | What GameMate does                                                                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Disabled**            | Never looks at your screen, not even when you press **Alt + Space**.                                                                                |
| **On-demand** (default) | Only looks and answers when you ask.                                                                                                                |
| **Observation**         | Watches your game and keeps a log of what it noticed on the Companion page, without pop-ups.                                                        |
| **Commentary**          | Watches your game and reacts when something happens, such as a kill, a round won or lost, a creeper nearby, low health, dying or finding a village. |
| **Quiet**               | Watches silently and uses what it saw only to answer your questions.                                                                                |

- In Commentary mode, use **How often to comment** to choose how often GameMate speaks up: **Rare** (big moments only), **Balanced**, or **Frequent**. Small moments get a quick word and big ones a bigger reaction. Things that happen close together become one comment, and it tries not to talk during a fight.
- **Reaction intensity** (Subtle, Normal, Expressive) and **Humor level** (None, Light, Playful) set how it sounds. It stays kind after bad moments, and it doesn't joke when that would feel wrong.
- **Show reactions as** picks text, voice, or both. **Tactical comments** adds a kind, useful observation now and then, based on what went wrong more than once. It never does so in games where GameMate only watches the match feed. In other competitive games it only does so between rounds, and it never points out enemies.
- **What to react to** turns whole kinds of moment on or off: combat, skill, teamwork, objectives, the match itself, and danger and discoveries.
- During a match GameMate keeps a short memory of what it saw, such as a streak, the same opponent getting you twice or a comeback on the scoreboard. That memory stays on your PC unless you use an online AI for the Companion, and it is gone when the match ends or you stop watching.
- In well-known competitive games (VALORANT, Overwatch, Counter-Strike, League of Legends, Apex Legends, Fortnite and others) GameMate looks only at the parts of the screen that show the kill feed and match banners, never the map or the area around your crosshair. It only copies the text there, and enter **Your in-game name** in the Companion settings so it can tell which feed lines are yours. Without a name it reacts to banners only, and games whose feed shows icons instead of names can't show it your kills. If you moved those parts of your HUD, you'll get fewer reactions. In other games it looks at the whole screen.
- In **Hollow Knight: Silksong**, GameMate doesn't send screenshots to the AI at all. It checks a few spots of the screen itself, on your PC: your masks (for hits, close calls and getting away), the death sequence, and the names Silksong shows when you meet a boss or enter an area, which it reads with Windows' own text recognition. It then reacts to deaths, close calls, boss fights (counting your attempts, so "tenth try" means something) and new areas, and stays quiet otherwise. Set Silksong to **Windowed Fullscreen**: in exclusive Fullscreen, Windows hides the game from GameMate and the Companion page says so.
- Outside Silksong, GameMate only knows what it can read in screenshots taken every few seconds. It doesn't read the game itself, so it can miss quick moments, its counts are only what it saw, and it can't judge things like aim or movement.
- Comments appear in the top-right corner of the screen for a few seconds. They never take focus, so your keyboard and mouse stay in the game. Click a comment to dismiss it. With **Show reactions as** set to both, **Hide text in fullscreen** keeps them off a game that fills the screen; you still hear them.
- In any watching mode, GameMate remembers what it saw recently, so questions like "What should I do next?" get better answers.
- Click **⏸ Pause** on the Companion page, or **Pause watching** in the tray icon's menu, to stop watching for a while. While GameMate is watching, the top of the chat window shows its status.
- GameMate only watches while a game it found (or Minecraft) is the active window, and only after you allowed game detection. When you alt-tab away, it stops. To spare your GPU, it only asks the AI about your screen when the picture has changed, at most every 8 to 12 seconds, and less often if your PC needs longer to answer.

### AI models

Open **⚙ Settings → Models** to choose the AI that runs on your PC. Not sure how to set one up? The **?** beside each AI, here and in **AI & online**, opens a short guide with the steps and the cost.

| Model                  | Download | Good for                                                     |
| ---------------------- | -------- | ------------------------------------------------------------ |
| **Qwen3.5 2B** (Fast)  | 1.9 GB   | Quick answers on most graphics cards                         |
| **Qwen3.5 4B** (Smart) | 3.4 GB   | Better answers, best with 6 GB or more of graphics memory    |
| **Qwen3.5 9B** (Best)  | 6.6 GB   | The best answers, best with 10 GB or more of graphics memory |

- Click **Download**, then **Use**. You can cancel a download, and if one fails, **Try again** continues where it stopped.
- All of them can see screenshots and work offline.
- GameMate's AI starts the first time you ask something, frees your graphics card and memory once it has been unused for 30 seconds, and stops completely when GameMate quits, even if GameMate crashes. Speech recognition, the natural voice and the kill-feed reader are freed the same way. For a longer wait, so the next answer doesn't wait a few seconds for the model to load again, change **Free the models' memory after** in **⚙ Settings → Models**.
- **Use my Ollama models:** turn this on to use models from your own Ollama install instead. Ollama must be running.
- Online AIs (Gemini, OpenAI, OpenRouter) are set up in **⚙ Settings → AI & online**, see below.

**Comment writer:** a small extra model (LFM2.5 1.2B, a 0.7 GB download) that GameMate trained to write the companion's comments, with separate training for shooters, sports games like Rocket League, and adventure games like Silksong, so each kind of game is talked about in its own terms. It writes a comment in under a second and needs about 1 GB of memory, so comments come quicker and more often. Your main model still watches the screen and answers your questions. Download it under **Comment writer** in **⚙ Settings → Models**; **Write comments with it** turns it on or off. It writes in English only for now: in other languages, your main model writes the comments. With **Leave more graphics memory for games** on, it runs on your PC's second graphics chip or the processor instead of the graphics card.

**Kill feed reader:** a small text reader (PaddleOCR, 31 MB) that reads what VALORANT and Apex Legends write on screen, on your processor: the kill feed, round banners and the score in VALORANT; knocks, eliminations, shield breaks, squads left, the ring and your squad's names in Apex, where it also follows your health and shield bars and your teammates' cards (knocked, revived, eliminated, respawned) by their colours. With it, GameMate doesn't need your main model to watch those two games, so your graphics card stays free for the game. In Apex it tells a knock from an elimination only by what the game writes, calls a clutch when you win a fight with the rest of your squad down, warns when another squad joins a fight, and sums up a messy fight in one comment. Download it under **Kill feed reader** in **⚙ Settings → Models**; it's used as soon as it's there. Other games' kill feeds are still read by your main model.

**Rocket League live data (optional):** Rocket League can tell GameMate itself who scored, who set it up, who made a save or an epic save, who demolished whom, when the ball hit the crossbar, the clock, overtime and the result, through the game's official [Stats API](https://www.rocketleague.com/developer/stats-api). GameMate then reacts to your goals, assists, saves and demos, to equalizers, last-second and overtime goals, hat tricks and comebacks, without reading the screen. The game doesn't share boost, car positions or movement with players, so GameMate only names a mechanic when the game names it itself (an aerial goal, a bicycle hit). The Stats API is off in the game by default. Turning it on is the one kind of game-file change GameMate's promise allows (see [What GameMate won't do](#what-gamemate-wont-do)), and you make it yourself:

1. Close Rocket League.
2. In the game's install folder (for the Epic Games version usually `C:\Program Files\Epic Games\rocketleague`), open `TAGame\Config\TAStatsAPI.ini` in a text editor, or `DefaultStatsAPI.ini` if there's no `TAStatsAPI.ini`. Windows may ask you to open the editor as administrator.
3. Change `PacketSendRate=0` to `PacketSendRate=10` and save.
4. Start Rocket League. GameMate connects by itself during matches; it only listens on your PC and never sends the game anything.

To turn it off again, set it back to `PacketSendRate=0`.

**Rocket League without live data:** GameMate follows the match from the screen, with no download and no AI model. It reads the scoreboard (both scores, the clock and overtime) and the popups the game shows you about your own play, such as Shot on Goal, Save, Epic Save, Center Ball, Clear Ball, First Touch, Aerial Hit, Goal, Assist and Aerial Goal. So it reacts to your goals and assists, your teammates' goals, goals against, equalizers, last-second and overtime goals, comebacks, saves, shots, centers, clears, kickoff touches, the mechanics the game names, overtime and the result. Small moments get a word now and then, never every time. It reads the game in English, with the default HUD; it can't tell when you've been demoed, which only live data says.

### Online AIs, Auto and wiki lookup

Click the AI name under the question box (for example **Qwen3.5 2B ▾**) to switch between **Auto**, a model on your PC and the online AIs you set up. **⚙ Settings → AI & online** has all the options:

- **Which AI answers:** choose **On this PC** or an online AI, separately for **Your questions** (chat and **Alt + Space**) and the **Companion** (always-on watching).
- **Auto:** once an online AI is set up, choose **Auto** for **Your questions** and GameMate picks an AI for each question:
  - **On this PC:** crafting recipes and quick questions. These are fast, free and stay on your PC.
  - **The online AI:** questions with a screenshot, and questions that need more thinking, such as builds and Nether portals, farms, redstone, strategy, bosses, "why" questions, long questions and long conversations.
  - If the chosen AI can't be reached (the AI on your PC can't start, you're offline, or an online AI's limit is used up), the next one answers.
  - A small note under each answer, and in the in-game window, shows which AI answered and why.
- **Setting up an online AI** (Google Gemini, OpenAI or OpenRouter; each works on its own):
  1. Click **Set up…** next to it, read what it sends and to whom, tick the box and click **Turn on**. Gemini and OpenRouter are for people aged 18 and older; OpenAI also allows ages 13 to 17 with a parent's or guardian's permission.
  2. Get an API key at [aistudio.google.com](https://aistudio.google.com/apikey), [platform.openai.com](https://platform.openai.com/api-keys) or [openrouter.ai](https://openrouter.ai/settings/keys). OpenAI and OpenRouter charge your account for what you use. If you live in the EU/EEA, Switzerland or the UK, Google's terms ask for a paid (billing-enabled) key in apps like GameMate.
  3. Paste it and click **Save**. GameMate checks it with that company, stores it encrypted on your PC, and lists the models your key can use.
  4. Pick a model. Gemini's Flash models and OpenAI's mini models are a good balance of speed, cost and quality. On OpenRouter prices differ a lot, so check them there first. A model marked **Text only** can't see screenshots.
  5. Turn **Use** off to pause it and keep your key. To stop using it, click **Turn off**: GameMate deletes the key.
- **More than one online AI:** set their order with ↑ and ↓. When one can't be reached or its limit is used up, GameMate asks the next one, and the AI on your PC last. Only AIs you turned on are asked, and jobs set to **On this PC** never go online. If a key is rejected, GameMate tells you instead of switching.
- **Follow-up questions:** keep asking without repeating yourself. After "How do I beat the Moon Lord?", ask "what does it drop?" or "and in expert mode?", and GameMate looks up the right thing. Reopening the in-game window after more than 10 minutes starts a new conversation.
- **Answer length:** answers get straight to the point in a sentence or three. Turn on **Detailed answers** in **⚙ Settings → AI & online** for longer explanations with steps and tips.
- **Look things up:** turn on **Look things up online**. When a question is about a boss, item, place or mechanic, the AI reads the matching page on your game's wiki (and for Minecraft mods, the mod's own wiki and its Modrinth page). The answer shows **Source:** with a link to it and the wiki's license. You can name another of your games the way players write it ("cs2", "ow2", "valo", its name in Arabic, or with a typo) and GameMate looks things up for that game. If the page has a fitting picture, it appears under the answer: the area map when you ask for a map or where something is, otherwise the page's main picture. Click a picture to open it on the wiki.
- **Official patch notes and news:** with **Look things up online** on, GameMate also reads the official news of the game you ask about: the studio's own patch notes (for example for VALORANT, League of Legends, Overwatch, Minecraft and Dota 2) and, for Steam games, the developer's Steam announcements. They are one more source next to the wiki and the web search: for the latest patch, an update or balance changes they come first, and for anything else only a post about what you asked is used. Official sources show an **Official** badge and the date they were published, and the answer says how old the notes are. GameMate keeps the notes it read on your PC for up to 60 days, so this also works offline. Turn it off with **Official patch notes and news** in **⚙ Settings → AI & online**, where **Clear saved patch notes** removes the saved copies. Some games have no official news GameMate can read (Fortnite, for example); the answer then says it couldn't check the official notes.
- **Search the web:** with Gemini set up (whichever AI answers), turn on **Search the web** in **⚙ Settings → AI & online**. Questions about what's current (the meta, tier lists, the latest patch or season) or what players recommend are searched with Google before the AI answers, and the AI can also search when the wiki doesn't have the answer (Reddit threads included). Only a short search query goes to Google, and the answer shows the pages Google used and Google's search suggestions.
- **Search the web without Gemini:** no key needed. With **Look things up online** on, turn on **Search the web without Gemini**. When your game's wiki and official news don't answer, or Google can't, GameMate searches DuckDuckGo with a few key words and reads pages from game wikis and official sites; other sites are only linked.
- When questions go to an online AI, the AI name under the question box and the in-game window show **☁**.

### Voice

Open **⚙ Settings → Voice**.

**Asking by voice**

1. Turn on **Ask with your microphone**.
2. Choose a speech model and click **Download**. You only do this once, and after that voice works offline. Every model understands all of GameMate's languages.
   - **Fast** (45 MB) is the quickest but mishears more often.
   - **Accurate** (81 MB) makes fewer mistakes.
   - **Best** (253 MB, Whisper Small) understands you best, also with an accent, but takes a few seconds longer. Recommended.

   If you downloaded a speech model with GameMate 0.1.3, it only understands English. It keeps working for English; for another language, the Voice page offers the multilingual version.

3. In a game, press **Alt + V** and ask your question. GameMate stops listening when you pause, then sends your question. In the chat window, click **🎤** instead.

Press **Alt + V** or click **🎤** again to stop listening early, or press **Esc** in the in-game window to cancel and hide it. The **Alt + V** shortcut only exists while voice input is turned on, so the key stays free for your games otherwise.

**GameMate's voice**

- **Read answers aloud:** Never, When I ask by voice (the default), or Always.
- **Read companion comments aloud:** speaks Commentary mode's reactions.
- **Two natural voices** sound like a real person. Each is a one-time download; it then runs on your PC and works offline. Choose one, and click **Download** next to it.
  - **Kokoro** (345 MB) speaks English, Spanish, French, Italian and Portuguese, with 37 voices to choose from: 28 American and British English voices, three Spanish, two Italian, three Portuguese and one French. Settings → Voice lets you listen to each one first.
  - **Supertonic** (401 MB) speaks all of GameMate's languages and has 5 female and 5 male voices. It's the voice for German, Arabic and Hindi.
- The Voice page shows which voice speaks your language. If the one you chose doesn't, GameMate reads nothing aloud and the page offers the other one. Until your voice is downloaded, GameMate reads nothing aloud either.
- Choose a **Voice** and set the **Volume** and **Speed**. Click **🔊 Test voice** to hear it.
- If you used GameMate 0.1.3's natural voice, its old English-only files are deleted after the update to free 340 MB. Download Kokoro again for the new version that speaks five languages.

### Language

The first time you open GameMate it asks for your language, starting on your PC's. Change it any time in **⚙ Settings → General → Language**; GameMate's windows switch right away.

- **Answers** come in the language you write in, so you can also ask in another language for a single question.
- **Game names and wiki pages** stay as they are. Most game wikis are in English, so GameMate looks pages up by their English name and answers you in your language. Common game words you write in your language (such as "Diamanten" or "الألماس") are looked up in English for you.
- **Voice input** understands your language, and answers are read aloud in it by the natural voice you chose, if that voice speaks your language (see [Voice](#voice)).

### Updates

GameMate checks for a new version when it starts and every few hours. When there is one, a notice above the message box shows the version, its release date and what changed (in your language, and for every version you skipped), with a link to the release page. Click **Download** to get it, with its progress shown, or **Later** to hide the notice for that version. When it's downloaded, click **Restart and update**, or it installs the next time you quit GameMate; nothing restarts on its own. Downloads are checked before they install, and a damaged one is thrown away. **⚙ Settings → About GameMate** shows your version, the latest one and when GameMate last checked, with **Check for updates**. There you can also turn off **Check for updates automatically**, or turn on **Download updates automatically** (it downloads in the background, but not while you're in a game). After an update, GameMate shows what changed in that version; **⚙ Settings → About GameMate → What’s new** shows it again.

### Chat window

- The top of the window shows your Minecraft version and the companion mode. Click either to change it, or click **⚙** for all settings.
- Type your question and press **Enter** to send it. Use **Shift + Enter** for a new line. On a new chat, click one of the suggestions to try GameMate out.
- While GameMate is answering, **Send** becomes **■**. Click it to stop the answer; your question goes back into the message box so you can change it and ask again.
- To ask about what's on screen, click **📷 Screenshot** under the message box and choose your game window or screen. GameMate takes a fresh screenshot each time you send a question. With it on, you can also press **Enter** with an empty message to ask "What is happening on my screen?".
- Click **New chat** to clear the conversation.
- Click the AI name under the question box to pick which AI answers. Get more models in **⚙ Settings → Models**.
- Closing the window keeps GameMate running in the system tray, so the in-game shortcuts and the companion keep working. Right-click the tray icon to open it again or to quit. To make the close button quit GameMate instead, turn off **Keep running in the tray** in **⚙ Settings → General**. When GameMate quits, it frees the AI model's memory right away.

## Troubleshooting

If something goes wrong, **⚙ Settings → Privacy & legal → Open log folder** opens GameMate's log, which you can attach to a bug report. It doesn't contain your questions or answers.

**"Windows protected your PC" when installing**
The installer isn't code-signed yet, so Windows SmartScreen doesn't recognize it. Click **More info**, then **Run anyway**.

**Alt + Space does nothing**
Another app may already use that shortcut, for example PowerToys Run. The chat window shows a notice when this happens. Pick a different shortcut in **⚙ Settings → General**, or change or turn off the other app's shortcut and restart GameMate. Also check that GameMate is still running in the system tray.

**The GameMate window doesn't show up over my game**
Switch the game to windowed or borderless fullscreen. In Minecraft, press **F11** to toggle fullscreen.

**GameMate says "I can't help with that"**

Everything the AI writes goes through a filter that blocks sexual content, drugs, slurs, graphic gore and help with hurting people, and replaces swear words with \*\*\*. Questions about fighting, weapons and potions are fine. Questions about drugs are blocked even in games that have them. The filter works with word lists, so it can be wrong: try other words, or report it.

**A recipe looks wrong or is missing**
GameMate knows the crafting-table recipes of the newest plain Minecraft (or your modpack's Minecraft version). Items that are smelted, brewed, traded or built in the world (such as Nether portals) don't have a crafting recipe. Recipes for items from mods come from your modpack's own files (see **Minecraft modpacks** above); if your pack changes them with scripts, check the recipe viewer in the game (JEI or EMI).

**GameMate doesn't recognize my game**
Click **Scan for games** in **⚙ Settings → Games** after installing it. If no launcher knows it, use **Add a game that's running…** while the game is open. You can also pick the game yourself at the top of the chat window.

**My modpack isn't listed**
GameMate lists packs installed with CurseForge in its default folder. For other launchers, start the pack and leave **Modpack** on **Detect the one I'm playing**; GameMate then reads the mods of the pack that's running.

**The first answer takes a while**
The very first time, your graphics card's driver prepares the AI for your card, which can take up to a minute. After that, answers come in seconds. Each time GameMate's AI starts, it also needs a few seconds to load the model.

**"The built-in AI couldn't start: there isn't enough graphics memory"**
Choose a smaller model in **⚙ Settings → Models**, close other programs that use the graphics card, or lower your game's graphics settings.

**A model download failed**
Check your internet connection and free disk space, then click **Try again** in **⚙ Settings → Models**. It continues where it stopped.

**"Could not reach Ollama. Is it running?"** (only if you use Ollama models)
Start Ollama from the Start menu, then click **↻** in **⚙ Settings → Models**. To download an Ollama model, run `ollama pull qwen3.5:2b`.

**There's no 📷 Screenshot button**
The selected Ollama model can't see images, or the Companion is set to **Disabled**. All of GameMate's built-in models can see screenshots.

**My game window isn't in the list**
Make sure the game is open and not minimized, then open the list again. If it still doesn't appear, choose your whole screen instead.

**Commentary mode never says anything**
Check the status on the Companion settings page. It needs Minecraft to be the active window and a model that can see screenshots. GameMate only comments on moments it can read on screen, so try **How often to comment: Frequent**. Smaller models may miss things, and **Qwen3.5 4B** sees more if your graphics card has room for it.

**Alt + V does nothing, or the 🎤 button is missing**
Turn on **Ask with your microphone** in **⚙ Settings → Voice** and download the speech model. If another app uses **Alt + V**, the Voice page tells you, and you can still click **🎤**.

**"GameMate is not allowed to use the microphone"**
Open Windows **Settings → Privacy & security → Microphone** and allow desktop apps to use the microphone.

**GameMate doesn't understand me**
Speak after the 🎤 lights up, and pause briefly when you're done. Try the **Accurate** speech model, and check that the right microphone is set as the default in Windows sound settings.

**"Gemini (or OpenAI, OpenRouter) rejected the API key" or "usage limit was reached"**
Check the key where you got it (for example aistudio.google.com) and paste it again in **⚙ Settings → AI & online**. Free keys have per-minute and daily limits, and the Companion can use them up quickly, so consider setting **Companion** back to **On this PC**.

**Answers are slow**
Your game and the AI model share your graphics card. Try a smaller model, close other apps that use the graphics card, or lower your game's graphics settings.

## Privacy

GameMate is local by default. The first time you open it, it shows a short summary of how it handles your data and asks you to accept the [Terms of Use](docs/TERMS.md) and confirm your age (16 or older, or younger with a parent's or guardian's permission). The full [Privacy Policy](docs/PRIVACY.md) explains everything below in detail. GameMate shows both in your language (the English version is binding; a lawyer has not yet checked the translations), with a button for the English text, and they are also in this repository: [German](docs/de/TERMS.md), [French](docs/fr/TERMS.md), [Arabic](docs/ar/TERMS.md), [Spanish](docs/es/TERMS.md), [Portuguese (Brazil)](docs/pt/TERMS.md), [Italian](docs/it/TERMS.md) and [Hindi](docs/hi/TERMS.md). The Terms describe both natural voices and include the use restrictions of Supertonic, which its license requires. After updating GameMate you accept the new Terms once. Both can be read again in **⚙ Settings → Privacy & legal**, where you can also see and withdraw each consent you gave, or withdraw your acceptance of the Terms (GameMate then stays closed to use until you accept again). GameMate goes online for nothing, not even update checks, before you accept. Optional features use the internet only when you turn them on:

- **Gemini** sends the questions and screenshots for the jobs you set to Gemini to Google, under the [Gemini API terms](https://ai.google.dev/gemini-api/terms) and [Google's Privacy Policy](https://policies.google.com/privacy). GameMate asks for your agreement before you can add a key, and Google requires you to be 18 or older. That includes recent observations from the companion and, if the Companion is set to Gemini, its screenshots. Your API key is encrypted with Windows' per-user protection, and GameMate never shows it again or sends it anywhere except Google.
- **OpenAI** gets the same kinds of data when it answers, under its [Services Agreement](https://openai.com/policies/services-agreement/) and [Privacy Policy](https://openai.com/policies/privacy-policy/). OpenAI requires you to be 13 or older, with a parent's or guardian's permission if you are under 18.
- **OpenRouter** gets the same kinds of data when it answers and passes them to the company that runs the model you picked, under its [Terms](https://openrouter.ai/terms) and [Privacy Policy](https://openrouter.ai/privacy). GameMate asks it to use only companies that don't collect your data. OpenRouter requires you to be 18 or older.
- **Web search with Google** (needs Gemini, whichever AI answers) sends only a short search query made from your question's key words and the game's name, such as "Overwatch characters currently meta", to Google through Gemini, with your API key. In a modpack it names the pack instead ("StoneBlock 4 Echo of The Machinist"). It counts toward your key's free Google Search allowance.
- **Online lookups** send only the topic, such as "Nether Portal", to your game's wiki, and for Minecraft mods the mod's name to Modrinth and the topic to the mod's own wiki (or the Feed The Beast Wiki). To link the mods in your pack to their Modrinth pages, GameMate sends Modrinth the fingerprints of your mod files, once per pack. The pictures in answers are downloaded from the same wikis by GameMate itself; GameMate's windows never go online.
- **Official patch notes and news** (part of online lookups) download the game's official news pages, such as its studio's website and its Steam announcements from Valve. Only the page is requested, never your question. GameMate keeps the pages it read on your PC for up to 60 days.

Otherwise, GameMate's AI runs on your own computer. Its engine only accepts requests from GameMate on this PC (`127.0.0.1`, with a new random key each time it starts), and Ollama, if you use it, is local too. The AI engine comes with the installer. AI models are downloaded once from Hugging Face when you click **Download**, and every file is checked against a known checksum; GameMate never downloads programs. Update checks only ask GitHub for the latest GameMate version, and you can turn them off. GameMate takes screenshots only:

- when you send a question with **📷 Screenshot** on,
- when you press **Alt + Space** with **📷** turned on, and
- while a game is the active window, if you've turned on Observation, Commentary or Quiet mode. These modes are off by default. The tray icon and the chat window always show whether GameMate is watching.

GameMate looks for games only after you allow it in **⚙ Settings → Games**. Then it reads your launchers' game lists, your CurseForge modpacks, the mod files of the pack you use and the name of the program in front. This stays on your PC; to find wikis, only game names are sent to wiki.gg and Fandom. **Turn off** forgets everything it found.

Screenshots go only to the AI you chose and are never saved to disk. What GameMate noticed is kept in memory only, and is forgotten when you switch back to On-demand or Disabled or quit GameMate. GameMate doesn't send your conversations anywhere, collect usage data or require an account. Choose **Disabled** to turn off all screen access.

GameMate keeps a small log file on your PC of what it did, such as starting the AI or checking for updates, to help find problems. It never contains your questions or answers and is never sent anywhere. **⚙ Settings → Privacy & legal → Open log folder** shows it.

GameMate only uses the microphone while 🎤 is lit, after you press **Alt + V** or click **🎤**. Your voice is turned into text on your PC and is never recorded to disk or sent anywhere. Speech models and the natural voices are downloaded once from Hugging Face when you click **Download**, and the voices read aloud on your PC: no text is sent anywhere to be spoken.

**Deleting your data:** click **Delete my data** in **⚙ Settings → Privacy & legal** (or on the first-start screen) to remove everything GameMate stored on your PC (settings, your API keys, the log, saved patch notes, what was read from your mods, and the AI models, speech models and voices you downloaded) and start fresh. Data already sent to an online service is covered by that service's policies.

## What GameMate won't do

GameMate is an assistant, not a bot. It never plays games for you, controls your keyboard or mouse, provides cheats, or modifies game files or processes. In competitive games, check the game's rules before using the companion during ranked matches.

The only exception is a setting that a game documents itself for turning on its official data feed, such as `PacketSendRate` in Rocket League's Stats API settings file. That setting only lets the game share match data on your PC; it changes nothing about how the game plays. GameMate never changes anything else in a game's files, and it doesn't make even that change for you: you make it yourself, following the steps in this README, and you can undo it the same way.

## Credits

- GameMate's built-in AI engine is [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT License).
- The built-in models are [Qwen3.5](https://huggingface.co/Qwen) by the Qwen team (Apache 2.0), in versions prepared by [Unsloth](https://huggingface.co/unsloth).
- The kill feed reader is [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)'s PP-OCRv6 small text detection and recognition by PaddlePaddle (Apache 2.0), following [RapidOCR](https://github.com/RapidAI/RapidOCR) (Apache 2.0), run with [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT).
- The comment writer is [LFM2.5 1.2B](https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct) by Liquid AI, with GameMate's own fine-tuning, under the [LFM Open License v1.0](https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct-GGUF/blob/main/LICENSE). That license doesn't cover commercial use by organizations with US$10 million or more in yearly revenue.
- Speech recognition uses [Whisper](https://github.com/openai/whisper) (MIT), converted by [onnx-community](https://huggingface.co/onnx-community).
- The natural voice Kokoro is [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) (Apache 2.0), run with [kokoro-js](https://github.com/hexgrad/kokoro/tree/main/kokoro.js) (Apache 2.0). Its pronunciation comes from [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL-3.0-or-later), which comes with GameMate (see the [third-party notices](licenses/THIRD-PARTY-NOTICES.md)).
- The natural voice Supertonic is [Supertonic 3](https://huggingface.co/Supertone/supertonic-3) by Supertone (OpenRAIL-M license), run with [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT) following Supertone's [sample code](https://github.com/supertone-oss-archive/supertonic) (MIT).
- Wiki answers come from each game's community wiki, such as [minecraft.wiki](https://minecraft.wiki) (CC BY-NC-SA 3.0); every answer shows its source and that wiki's license. Pictures come from the same wikis, are credited with the wiki's name and link to their page there. Mod descriptions come from [Modrinth](https://modrinth.com). Answers about your modpack come from your own mod files, and link to each mod's wiki or page. Patch notes and news come from each game's studio and its Steam announcements, and every answer links to the post it used.
- GameMate isn't affiliated with Mojang or Microsoft. Minecraft is a trademark of Mojang.

## Contributing

Bug reports, ideas and fixes are welcome, and native speakers who can improve a translation are especially welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) to get started, and please follow the [code of conduct](CODE_OF_CONDUCT.md). Found a security problem? Report it privately as described in [SECURITY.md](SECURITY.md).

## License

GameMate is free software: you can redistribute it and change it under the terms of the [GNU General Public License](LICENSE), version 3 or (at your option) any later version. It comes with no warranty. The AI models, voices and game wikis GameMate downloads or reads have their own licenses (see [Credits](#credits)).

## Building from source

For developers who want to run GameMate from the code:

```bash
git clone https://github.com/TSCKey/gamemate.git
cd gamemate
npm install
npm run dev
```

To build a Windows installer, run `npm run build:win`; it ends up in `dist/`. To publish a release that installed copies update to, raise `version` in `package.json`, write that version's patch notes in all eight languages (`src/shared/patchNotes/<version>/`; a test fails without them), commit, and push a matching tag (`git tag -a v1.0.2 -m "GameMate 1.0.2"`, then `git push origin v1.0.2`). GitHub Actions builds the installer and publishes it, with the English patch notes as the release text and eSpeak NG's source and build script beside the installer. [docs/RELEASING.md](docs/RELEASING.md) says what a release needs for installed copies to update to it. eSpeak NG itself is rebuilt only when needed, with the **Build eSpeak NG** workflow (`scripts/espeak/build.sh`); its output goes in `vendor/espeak-ng/`.

To refresh the bundled Minecraft data, run `node scripts/build-minecraft-data.mjs`.

Built with Electron, React, TypeScript, llama.cpp and Ollama. Speech recognition uses OpenAI's Whisper (MIT), converted by [onnx-community](https://huggingface.co/onnx-community) and run with [Transformers.js](https://github.com/huggingface/transformers.js) (Apache-2.0). Minecraft item and recipe data comes from [PrismarineJS/minecraft-data](https://github.com/PrismarineJS/minecraft-data) (MIT). Wiki lookups read each game's community wiki under that wiki's license. GameMate is not affiliated with Mojang or Microsoft.
