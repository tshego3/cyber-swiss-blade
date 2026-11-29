var e=`---
title: On-device AI tools
summary: Use the On-device AI module to chat with a local model, redact personal data, suggest emoji, transcribe speech, find filler words, and clean up audio.
category: AI and design
order: 150
---

# On-device AI tools

The On-device AI module runs language and speech models in your browser. Your text and audio stay on this device; only the model files come from the internet. Use this article to learn what each tool does, what it downloads, and how to fix common problems.

## Before you start

| Requirement | Details |
| --- | --- |
| Browser | A current Chrome, Edge, Safari, or Firefox. Chrome is tested. |
| Memory | 3 GB or more for the smallest chat models. Voz needs up to 1.2 GB for itself. |
| Storage | 300 MB to 800 MB for each chat model, and 70 MB to 470 MB for each other tool. |
| WebGPU | Optional. With WebGPU, the chat and Voz run much faster. Without it, they run on the CPU. |
| Network | Necessary for the first run of each tool. After that, the tools work offline. |

> **NOTE:** Private browsing windows often block browser storage. Use a normal window, or the models download again on each visit.

## Open the module

1. Open [On-device AI](app:ai).
2. Select a tab: Chat, Redact, Emo, Voz, Uhm, or Clear.

Each tool runs in a Web Worker, so the page stays responsive while a model loads or works. When you leave a tab, the tool stops and frees its memory.

## Chat with a local model

The Chat tab runs GGUF language models with wllama, a WebAssembly build of llama.cpp.

### Load a model

1. Open the [Chat](app:ai/chat) tab.
2. Do one of these steps:
   - In the model list, select **Download** next to a model. Read the size and the licence, then select **Download** again.
   - In the model list, select **Use** next to a model that shows **Downloaded**.
   - Drop a \`.gguf\` file on the drop zone, or select the drop zone to browse for a file.

**Result:** The page shows "Chatting with" and the model name.

To stop a download, select **Cancel download**. The next download continues from where it stopped.

| Model | Download | Licence |
| --- | --- | --- |
| Gemma 3 270M Instruct (Q8_0) | 278 MB | Gemma |
| SmolLM2 360M Instruct (Q8_0) | 369 MB | Apache-2.0 |
| Qwen3 0.6B (Q4_K_M) | 378 MB | Apache-2.0 |
| Qwen3 0.6B (Q8_0) | 610 MB | Apache-2.0 |
| Qwen3.5 0.8B (Q4_0) | 537 MB | Apache-2.0 |
| Llama 3.2 1B Instruct (Q4_K_M) | 770 MB | Llama 3.2 Community License |

### Send a message

1. Type your message.
2. Press Enter to send it. Press Shift+Enter to add a new line.
3. To stop a long reply, select **Stop**. The text that the model wrote so far stays in the chat.

Reasoning models, such as Qwen3, think before they answer. Their reasoning shows in a collapsed **Thinking** section above the answer. The chat does not send old reasoning back to the model.

### Change the settings

Open **Settings** below the message box.

| Setting | Range | Default | Effect |
| --- | --- | --- | --- |
| System prompt | Any text | You are a helpful assistant. | Tells the model how to behave. Leave it empty to send no system prompt. |
| Temperature | 0 to 2 | 0.7 | Lower values give more focused replies. Higher values give more varied replies. |
| Maximum reply length | 16 to 4096 tokens | 1024 | Stops a reply at this length. |

The context window is 4096 tokens, or less if the model supports less.

### Save or clear a chat

- To save the chat as a Markdown file, select **Download transcript**. The file does not include the reasoning.
- To start again with the same model, select **New chat**.
- To load a different model, select **Change model**. The current chat ends.

The module does not save chats. When you leave the tab or reload the page, the chat is gone.

### Delete a downloaded model

1. Select **Change model**.
2. Select the delete icon next to the model.
3. Select **Delete**.

## Redact personal data

Redact finds personal data in text in 27 European languages and replaces each item with a numbered placeholder, such as \`[GIVEN_NAME_1]\` or \`[EMAIL_1]\`.

1. Open the [Redact](app:ai/redact) tab.
2. Type or paste the text.
3. To also replace company names, select **Also redact company names**.
4. Select **Redact text**.

**Result:** The redacted text shows, with a table of each placeholder, its type, the original text, and the confidence.

To put the original values back into a different text, for example a reply from another tool:

1. Paste the text into **Text with placeholders**.
2. Select **Restore**.

The tool keeps the placeholders only until you leave the tab.

## Suggest emoji

Emo suggests emoji for short text in 22 languages.

1. Open the [Emo](app:ai/emo) tab.
2. Type a short text, for example "Pay my bills".
3. Optional: select a skin tone.
4. Select an emoji to copy it.

## Transcribe speech

Voz turns speech into text in 25 European languages, with a start and end time for each word.

1. Open the [Voz](app:ai/voz) tab.
2. Drop an audio or video file, or select the drop zone to browse.
3. Select **Transcribe**.
4. Copy the transcript, or select **Download text** or **Download subtitles** to save a \`.txt\` or \`.srt\` file.

## Find filler words

Uhm finds "um", "uh", and "hmm" in a recording. It listens to the sound itself and needs no transcript. It is trained on English.

1. Open the [Uhm](app:ai/uhm) tab.
2. Drop an audio or video file.
3. Select a sensitivity:
   - **Strict** gives fewer false hits.
   - **Balanced** is the default.
   - **Sensitive** finds more fillers, with more false hits.
4. Select **Find filler words**.

**Result:** The page shows the number of fillers, the fillers per minute, and a table with the time of each filler.

## Clean up audio

Clear removes noise and room echo from speech and sets the loudness.

1. Open the [Clear](app:ai/clear) tab.
2. Drop an audio or video file.
3. Select a loudness target:

   | Target | Loudness |
   | --- | --- |
   | Podcast | -19 LUFS |
   | Streaming | -14 LUFS |
   | Broadcast | -23 LUFS |
   | Keep the current level | No change |

4. Select **Enhance audio**.
5. Compare the original and enhanced audio in the players, then select the download button to save the file.

The output is a 48 kHz mono WAV file.

## Downloads and storage

| Tool | First download | Where it is stored |
| --- | --- | --- |
| Chat | 278 MB to 770 MB for each model | Browser storage (OPFS) |
| Redact | About 85 MB | Browser cache |
| Emo | About 70 MB | Browser cache |
| Voz | About 470 MB | Browser cache |
| Uhm | About 110 MB | Browser cache |
| Clear | About 85 MB | Browser cache |

The tool runtimes come from this site. The model weights come from Hugging Face. To remove the cached models of all tools, clear the site data for this app in your browser settings.

## Privacy and licences

- Text and audio do not leave the device. The tools process them in the browser.
- The model files download from Hugging Face.
- Redact, Emo, Voz, Uhm, and Clear use the Desert Ant Labs SDKs. The SDKs send device licence events to \`events.desertant.com\`. The Desert Ant Labs licence is free up to 100,000 monthly active devices.
- The chat models have their own licences. The model list links to each licence.

## Troubleshooting

| Problem | Cause | Fix |
| --- | --- | --- |
| "Unable to load the model." | The network failed during the first download. | Check the connection and try again. |
| "This browser could not store the model." | The browser blocks storage, often in private browsing. | Use a normal window. |
| "Not enough memory on this device for this model." | The model is too large for the device. | Use a smaller chat model, or close other tabs. |
| "This is not a GGUF file." | The file is not a GGUF model, or it is damaged. | Use a \`.gguf\` file, and download it again if necessary. |
| "This file could not be read as audio." | The browser cannot decode the file. | Convert the file to WAV or MP3. |
| The chat replies slowly. | The browser has no WebGPU, so the model runs on the CPU. | Use a current Chrome, or a smaller model. |
| A model downloads again after a reload. | The browser cleared its storage. | Use a normal window, and do not clear site data. |

## Related links

- [Desert Ant Labs Clear](https://desertant.com/models/clear/)
- [Desert Ant Labs Emo](https://desertant.com/models/emo/)
- [Desert Ant Labs Redact](https://desertant.com/models/redact/)
- [Desert Ant Labs Uhm](https://desertant.com/models/uhm/)
- [Desert Ant Labs Voz](https://desertant.com/models/voz/)
- [Desert Ant Labs licence](https://license.desertant.com/)
- [wllama on GitHub](https://github.com/ngxson/wllama)
- [llama.cpp portable runtime](doc:ai-agent-operational-model-llama-cpp)
`;export{e as default};