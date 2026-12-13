# Privacy Policy

Version 5 · Last updated: 13 December 2026

This policy explains what happens to your personal data when you use GameMate. It is written to meet the EU General Data Protection Regulation (GDPR), the German Telecommunications Digital Services Data Protection Act (TDDDG) and the Personal Data Protection Law of the Kingdom of Saudi Arabia (PDPL).

## 1. Who is responsible

**Omar Abulebda**, the provider of GameMate.
Email: [TSCKey1@outlook.com](mailto:TSCKey1@outlook.com)

## 2. The short version

- GameMate runs on your PC. **We do not receive, collect or store any of your data.** There is no GameMate server, no account, no advertising, no analytics and no tracking. The only exception is what you email us yourself.
- Everything GameMate keeps stays on your PC, in your Windows user folder.
- GameMate only connects to other companies' services when you use a feature that needs them. Features that send your data elsewhere (Google Gemini, OpenAI, OpenRouter, web search, online lookups, finding your games' wikis) are **off until you turn them on**, and you can turn them off at any time. You can turn on finding your games and online lookups on the screen GameMate shows after you accept the Terms of Use, or any of these features later in **Settings**.
- **Delete my data** in **Settings → Privacy & legal** removes everything GameMate stored on your PC.

## 3. What GameMate keeps on your PC

GameMate stores the following in its folder in your Windows user profile, readable only by your Windows account. Storing it is necessary to provide the features you use (§ 25 (2) no. 2 TDDDG).

| What                                                                                                                    | Why                                                                        | How long                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Your settings, including when you accepted these documents and gave each consent                                        | To remember your choices, and as the record of your consents               | Until you change them or delete your data                                                     |
| Your API keys for online AIs (Gemini, OpenAI, OpenRouter), if you add any, encrypted by Windows                         | To use those AIs                                                           | Until you remove them, withdraw your consent for that AI or delete your data                  |
| AI models, speech models and voices you downloaded                                                                      | To run the AI on your PC                                                   | Until you remove them or delete your data                                                     |
| Games found or added: name, folder or program, wiki address                                                             | To help with the game you are playing                                      | Until you withdraw that consent or delete your data                                           |
| Official news and patch notes GameMate read (pages from game sites, nothing about you)                                  | To answer questions about the game, such as the latest patch, also offline | Up to 60 days; cleared in Settings → AI & online or with your data                            |
| Index of your modpack's mod files (the names, recipes and guide-book pages inside your mods, nothing about you)         | To answer questions about your modpack exactly, also offline               | Until you clear it in Settings → Games or delete your data; at most about 400 MB              |
| Update details: when GameMate last checked, the update notice you closed, and a downloaded update until it is installed | To tell you about a new version once, and to install it                    | Until the next check or until the update is installed; the details are deleted with your data |
| A log of what GameMate did (for example starting the AI or checking for updates), without your questions or answers     | To find and fix problems                                                   | About 1 MB, older entries are overwritten; deleted with your data                             |
| Your in-game names, if you enter them                                                                                   | To recognize your own lines in a game's kill feed                          | Until you change them or delete your data                                                     |

Your conversations, screenshots, voice recordings and what the companion noticed are **kept in memory only** and are gone when you close the chat, switch the companion off or quit GameMate. Screenshots and voice recordings are never saved to disk.

## 4. What GameMate does on your PC

- **Your screen** is captured only when you send a question with a screenshot, press the in-game shortcut with screenshots turned on, or while the companion is set to watch your game. You choose this in the app; the companion is off by default.
- **Text on your game's screen:** for Hollow Knight: Silksong, the companion reads boss and area names off your screen with Windows' own text recognition, and reads the game's language setting from the game's own log file. For Rocket League, it reads the scoreboard and the game's popups (such as "Epic Save") the same way. With the kill feed reader downloaded, it reads VALORANT's and Apex Legends' kill feed and banners, including the names in them, with that reader. All of this happens on your PC only, and the screen captures stay in memory as described above.
- **A game's own match data:** if you turn on Rocket League's Stats API in the game's settings file, GameMate receives the game's match data (such as players' names, goals, saves and the clock) over a connection on your PC only. It never sends the game anything, and the data stays in memory like the rest of what the companion noticed.
- **Your microphone** is used only while voice input is on and you press the voice shortcut or 🎤. Your speech is turned into text on your PC.
- **Reading aloud:** the natural voice you downloaded (Kokoro or Supertonic) turns answers and comments into speech on your PC. For Kokoro, eSpeak NG, which comes with GameMate, works out the pronunciation on your PC as well. No text is sent anywhere to be read aloud.
- **The AI model** that runs on your PC (GameMate's own engine, which comes with GameMate, or Ollama if you use it) receives your questions and screenshots on your PC only.

## 5. Optional features that need your consent

These features are off until you turn them on. Turning one on is your consent to what is described here (Art. 6 (1) (a) GDPR, § 25 (1) TDDDG, PDPL). You can withdraw each consent at any time by turning the feature off; this stops the feature and does not affect anything done before. You can also turn on finding your games and online lookups on the screen GameMate shows after you accept the Terms of Use.

### Finding your games (Settings → Games)

GameMate reads the game lists of Steam, Epic Games, Battle.net and Riot on your PC, your CurseForge modpack folders and the name of the program in front. This stays on your PC. To find each game's wiki, **only the game's name** is sent to wiki.gg and Fandom. Withdrawing this consent also deletes the list of games GameMate found.

For the Minecraft modpack you use, GameMate also reads the files of its mods (the names, recipes and guide books inside them) and its recipe scripts and datapacks, so answers can be exact for your pack. This also stays on your PC; you can turn it off in **Settings → Games**. It reads the pack's own files too: its quests, texts, guide pages and definitions (of characters, for example), the names its scripts give things, and the names in its settings files, but never a setting's value. Scripts are only read as text, never run.

### Online lookups (Settings → AI & online)

When a question is about something in a game, GameMate sends **the topic** (for example "Ender Dragon") to that game's wiki (such as minecraft.wiki, a Fandom wiki or a wiki.gg wiki), and for Minecraft mods the mod's name to Modrinth, and downloads the page text and pictures it shows you. Your question itself is not sent. For Hollow Knight: Silksong, GameMate also asks the game's wiki for its lists of bosses and areas, so it can recognize their names on your screen; nothing about you is sent.

For a question about something from a Minecraft mod, GameMate also sends the topic to that mod's own wiki when it has one (for example the Create Wiki on Fandom), or else to the Feed The Beast Wiki (ftbwiki.org). To link the mods in your pack to their Modrinth pages, it sends Modrinth the fingerprints (SHA-1 checksums) of your mod files, once per pack: they only say which mod files you have. When nothing in the pack's files fits a question that looks something up, the name asked about is also sent to the Feed The Beast Wiki and to Modrinth.

When you ask about a game, GameMate also downloads the game's official news pages, next to its wiki: the studio's own site, blog or changelog and the game's announcements on Steam (store.steampowered.com). Only the page is requested; nothing about your question is sent. Like any website, these sites see your IP address and handle it under their own privacy policies. You can turn this part off on its own in **Settings → AI & online**.

### Web search without Gemini (Settings → AI & online)

If you turn on **Search the web without Gemini**, GameMate sends a short search query made from your question's key words and the game's name to DuckDuckGo (html.duckduckgo.com), without an account, and reads some of the pages it finds: only sites reviewed for this (such as game wikis and the games' official sites), and only pages their robots.txt allows. Each of those sites gets only the page's address. Search results and pages are kept in memory for a few hours and are not saved. DuckDuckGo and those sites see your IP address and handle it under their own privacy policies. It is off until you turn it on. In a Minecraft modpack, the searches, with or without Gemini, name the pack instead of the game. For a pack you put together yourself with CurseForge, its name is not sent. If you also use the web search with Google described below, DuckDuckGo is only asked when Google can't answer.

### Web search (Settings → AI & online)

Only available while Gemini is on, and then also for answers from another AI. For questions about what is current (the meta, patches, seasons) or what players recommend, and when the wiki has no answer, GameMate or the AI makes a short **search query** from the key words of your question and the game's name (for example "Overwatch characters currently meta"), and GameMate sends only that query to Google through the Gemini API with your API key. Your conversation, screenshots and other questions are not sent with it. Google searches the web (including forums such as Reddit) and returns a summary, the pages it used and its search suggestions, which GameMate shows with the answer. Google processes the query under the Gemini API terms and its privacy policy (see Google Gemini below). Searches count toward your API key's free Google Search allowance; if billing is turned on for your key, Google may charge for searches beyond it.

### Online AIs (Settings → AI & online)

Google Gemini, OpenAI and OpenRouter each have their own consent and their own API key, and you can use any of them or none. Your questions go to the one you chose. If it can't be reached or its limit is used up, GameMate asks the next online AI **that you also turned on**, in the order you set, and last the AI on your PC. Jobs set to "On this PC" never go online. The AI that answers also gets the name of your game or modpack and what GameMate looked up for your question.

### Google Gemini (Settings → AI & online)

When Gemini answers your questions or watches your game, GameMate sends to Google: your questions, the conversation so far, the screenshots you attach or the companion takes, what the companion noticed recently, and your API key. Google processes this under the [Gemini API Additional Terms of Service](https://ai.google.dev/gemini-api/terms) and the [Google Privacy Policy](https://policies.google.com/privacy), as its own controller. Depending on your Google account, Google may use this data to improve its services. Google requires you to be 18 or older.

### OpenAI (Settings → AI & online)

When OpenAI answers your questions or watches your game, GameMate sends it the same kinds of data as described for Gemini, with your OpenAI API key. OpenAI (OpenAI Ireland Ltd if you live in the European Economic Area or Switzerland, otherwise OpenAI OpCo, LLC) processes this under its [Services Agreement](https://openai.com/policies/services-agreement/) and [Privacy Policy](https://openai.com/policies/privacy-policy/). According to OpenAI, data sent with an API key is not used to train its models unless you allow it, and is kept for up to 30 days to detect misuse. OpenAI requires you to be at least 13 years old, and to have the permission of a parent or guardian if you are under 18.

### OpenRouter (Settings → AI & online)

When OpenRouter answers your questions or watches your game, GameMate sends OpenRouter, Inc. (USA) the same kinds of data as described for Gemini, with your OpenRouter API key. OpenRouter passes it on to the company that runs the model you picked, which can be in any country and handles it under its own terms. GameMate asks OpenRouter to use only companies that don't collect your data. OpenRouter processes the data under its [Terms of Service](https://openrouter.ai/terms) and [Privacy Policy](https://openrouter.ai/privacy) and says it doesn't store your questions and answers unless you turn that on in your OpenRouter account. OpenRouter requires you to be 18 or older.

## 6. Connections that are not optional consents

- **Downloads you start** (AI models, speech models and the natural voices Kokoro (about 345 MB) and Supertonic (401 MB) from Hugging Face) connect to those services when you click **Download**, because you asked for them (Art. 6 (1) (b) GDPR). Ticking a download on that screen and pressing **Continue** also starts it. GameMate downloads only data (models and voices), never programs, and checks each file before using it.
- **Update checks** ask GitHub for the latest version of GameMate and its patch notes, shortly after GameMate starts and every few hours. A new version is downloaded only when you click **Download**, or by itself if you turn on **Download updates automatically**, and it installs when you restart or quit GameMate. We do this to deliver security fixes and improvements (our legitimate interest, Art. 6 (1) (f) GDPR). You can turn the checks off in **Settings → About GameMate**. GameMate makes no update check before you have accepted the Terms of Use. An update is installed only if it matches the checksum published with it on GitHub. In the version from the Microsoft Store, the Store installs updates and GameMate makes no update checks of its own.
- **Reporting an answer or writing to us:** **Report this answer** opens an email in your own mail program with your question, the answer, which AI wrote it and GameMate's version. You can change it, and nothing is sent until you send it. We then receive your email address and what you wrote, use them only to handle your message (our legitimate interest, Art. 6 (1) (f) GDPR), and delete them when that is done. Your mail provider and ours (Microsoft Outlook) carry the email.

Like any connection on the internet, these requests show the service your IP address and basic technical information (such as the app's name and version). We never receive this information.

## 7. Who receives data

Only the services you use through GameMate, each as its own controller under its own privacy policy: Google (Gemini), OpenAI, OpenRouter and the company that runs the model you pick there, the game wikis you look things up on (for example Fandom, wiki.gg, minecraft.wiki), Modrinth, DuckDuckGo (if you turn on web search without Gemini), the official news sites of games (such as Steam, from Valve), Hugging Face and GitHub (which belongs to Microsoft). We do not sell or share your data with anyone, because we never have it.

## 8. Transfers to other countries

Some of these services are based in, or process data in, the United States or other countries outside the EU and outside Saudi Arabia. Data reaches them only when you use the feature that connects to them. For transfers from the EU, these companies rely on safeguards under the GDPR such as the EU-US Data Privacy Framework or standard contractual clauses. If you live in Saudi Arabia, using these features means your data is transferred outside the Kingdom at your request.

## 9. Your rights

Under the GDPR you have the right to access your data (Art. 15), to correct it (Art. 16), to have it deleted (Art. 17), to restrict its processing (Art. 18), to receive it in a portable format (Art. 20), to object to processing based on legitimate interests (Art. 21), and to withdraw any consent at any time (Art. 7 (3)). Under the PDPL you have the right to be informed, to access your data and obtain a copy, to have it corrected, completed or updated, to have it destroyed, and to withdraw your consent.

Because everything GameMate stores is on your own PC, you can use most of these rights directly in GameMate: see and change your choices in Settings, turn optional features off, and use **Delete my data**. For data held by Google, OpenAI, OpenRouter, the wikis, Hugging Face or GitHub, contact those services. For anything else, email us at [TSCKey1@outlook.com](mailto:TSCKey1@outlook.com).

Uninstalling GameMate removes the program but keeps your data, so that it's there if you install GameMate again. To remove your data as well, use **Delete my data** before uninstalling, or delete the folder %APPDATA%\gamemate. Uninstalling the version from the Microsoft Store also removes the data it stored.

## 10. Complaints

You can complain to a data protection authority, in particular the one where you live or work:

- **In the EU:** your national data protection authority ([list of EU authorities](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en)). In Germany, this is the data protection authority of your federal state.
- **In Saudi Arabia:** the Saudi Data & AI Authority (SDAIA), which supervises the PDPL ([sdaia.gov.sa](https://sdaia.gov.sa)).

## 11. Children

GameMate is meant for people aged 16 and older, or younger with the permission of a parent or legal guardian. Gemini and OpenRouter are only for people aged 18 and older, as Google and OpenRouter require. OpenAI is for people aged 13 and older, with the permission of a parent or guardian if they are under 18. GameMate sends us nothing, so we don't receive data from anyone, children included.

## 12. No automated decisions

GameMate makes no decisions about you that have legal or similarly significant effects. The AI only answers your questions.

## 13. Changes to this policy

If we change this policy, the new version comes with a GameMate update, and GameMate shows it to you before you continue. You can always read the current version in **Settings → Privacy & legal**.

## 14. Translations

This policy is also available in other languages in GameMate. The translations are for your convenience. If a translation differs from the English version, the English version applies.
