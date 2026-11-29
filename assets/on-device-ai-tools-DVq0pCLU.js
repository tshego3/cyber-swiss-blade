var e=`---
title: On-device AI tools
summary: Use Chat and On-device AI to chat with local or online models, redact personal data, suggest emoji, transcribe speech, find filler words, and clean up audio.
category: AI and design
order: 150
---

# On-device AI tools

Two modules bring AI to this app. Chat talks to a GGUF model in your browser or to an online API, and saves your chats. On-device AI runs speech and text tools in your browser, and your text and audio stay on this device.

## Before you start

| Requirement | Details |
| --- | --- |
| Browser | A current Chrome, Edge, Safari, or Firefox. Chrome and Safari (WebKit) are tested. In Safari, Chat models run slower, because Safari uses the 32-bit compat build. |
| Account | Chat needs you to sign in, because it saves your chats and prompts and syncs them. On-device AI works without an account. |
| Memory | 3 GB or more for the smallest chat models. Voz needs up to 1.2 GB for itself. |
| Storage | 270 MB to 800 MB for each chat model, and 70 MB to 470 MB for each other tool. |
| WebGPU | Optional. With WebGPU, the chat and Voz run much faster. Without it, they run on the CPU. |
| Network | Necessary for the first run of each tool and for an online API. After that, local models work offline. |

> **NOTE:** Private browsing windows often block browser storage. Use a normal window, or the models download again on each visit.

Each model runs in a Web Worker, so the page stays responsive while a model loads or works. When you leave a module or a tab, the model stops and frees its memory.

## Chat

Open [Chat](app:chat). The page has your chats on the left (under **Chats** on a phone), the **Model** section, and the chat.

### Choose a model on this device

1. In **Model**, select **This device**.
2. Do one of these steps:
   - In **Models**, select **Download** next to a model. Read the size and the licence, then select **Download** again.
   - Select **Use** next to a model that shows **Downloaded**.
   - In **Search Hugging Face**, type a name and select **Search**. Select a repository, then select **Download** next to a file. If the repository has a vision projector, keep **Include the vision projector** selected so the model can read images.
   - Drop a \`.gguf\` file on the drop zone, or select the drop zone to browse.

**Result:** The page shows "Model:" and the model name.

To stop a download, select **Cancel**. An unfinished download starts again from the beginning next time. Models from a search show under **Other downloaded models**.

| Model | Download | Reads images | Licence |
| --- | --- | --- | --- |
| Gemma 3 270M Instruct (Q8_0) | 278 MB | No | Gemma |
| SmolLM2 360M Instruct (Q8_0) | 369 MB | No | Apache-2.0 |
| SmolVLM 256M Instruct (Q8_0) | 266 MB | Yes | Apache-2.0 |
| SmolVLM2 256M Video Instruct (Q8_0) | 266 MB | Yes, and video | Apache-2.0 |
| SmolVLM2 500M Video Instruct (Q8_0) | 520 MB | Yes, and video | Apache-2.0 |
| Qwen3 0.6B (Q4_K_M) | 378 MB | No | Apache-2.0 |
| Qwen3 0.6B (Q8_0) | 610 MB | No | Apache-2.0 |
| Qwen3.5 0.8B (Q4_0) | 537 MB | No | Apache-2.0 |
| Llama 3.2 1B Instruct (Q4_K_M) | 770 MB | No | Llama 3.2 Community License |

> **NOTE:** A model on this device unloads when you leave Chat or reload the page. Select **Use** to load it again. Downloaded models stay in browser storage.

### Use an online API

1. In **Model**, select **Online API**.
2. In **Service**, select a service, or select **Other OpenAI-compatible API**.
3. Check the **Endpoint address** and the **Model** name.
4. If the service needs one, type your **API key**.
5. Select **Save**.

| Service | Endpoint address | API key |
| --- | --- | --- |
| OpenRouter | \`https://openrouter.ai/api/v1/chat/completions\` | Necessary |
| Hugging Face Inference | \`https://router.huggingface.co/v1/chat/completions\` | Necessary |
| OpenAI | \`https://api.openai.com/v1/chat/completions\` | Necessary |
| Ollama on this device | \`http://localhost:11434/v1/chat/completions\` | Not used |
| LM Studio on this device | \`http://localhost:1234/v1/chat/completions\` | Not used |

Messages go straight from your browser to the service. They do not pass through this app's server. The API key stays on this device and never syncs. To remove it, select **Forget key**.

If you use Ollama or LM Studio, allow this site as an origin. For Ollama, set the \`OLLAMA_ORIGINS\` environment variable to this site's address, then restart Ollama. For LM Studio, turn on CORS in the server settings.

### Send a message

1. Type your message.
2. Optional: select **Attach** to add files.
3. Press Enter to send. Press Shift+Enter to add a new line.
4. To stop a long reply, select **Stop**. The text that the model wrote so far stays in the chat, marked **Stopped**.

Replies show as formatted text: lists, tables, code blocks, and links. Links open in a new tab, and images in a reply show as links. Reasoning models, such as Qwen3, show their reasoning in a collapsed **Thinking** section above the answer.

### Attach files

| File | What the model gets | Limit |
| --- | --- | --- |
| Text: \`.txt\`, \`.md\`, \`.csv\`, \`.json\`, \`.log\` | The text | 2 MB |
| PDF | The text of the first 100 pages | 20 MB |
| Image: PNG, JPEG, WebP, GIF | The image | 12 MB |
| Video: MP4, WebM, MOV | 8 frames from across the video | 200 MB |

Text from files is limited to 60,000 characters. Images and video need a model that reads images, or an online API model that accepts images. A scanned PDF has no text to read.

The model gets the text of a document again with your later messages, until you leave Chat or reload the page. The chat saves only the names of attached files, not their contents. When you continue a chat on another visit, attach the files again if the model needs them.

### Use saved prompts

1. Select **Prompts**.
2. To save a prompt, type a **Name** and the **Prompt**, then select **Save prompt**.
3. Next to a saved prompt, select **Insert** to add it to your message, or **Use as system prompt**.

Saved prompts sync to your other devices.

### Change the settings

Open **Settings** below the message box. The settings save when you change them and sync to your other devices.

| Setting | Range | Default | Effect |
| --- | --- | --- | --- |
| System prompt | Any text | You are a helpful assistant. | Tells the model how to behave. Leave it empty to send no system prompt. |
| Temperature | 0 to 2 | 0.7 | Lower values give more focused replies. Higher values give more varied replies. |
| Maximum reply length | 16 to 4096 tokens | 1024 | Stops a reply at this length. |

The context window of a model on this device is 4096 tokens, or less if the model supports less.

### Manage chats

- Chats save as you go and sync to your other devices. Select a chat in the list to continue it. Chat shows only your own chats.
- A saved message keeps at most 100,000 characters. The model still gets the full text when you send it.
- To start again, select **New chat**.
- To save a chat as a Markdown file, select **Download transcript**. The file does not include the reasoning.
- To remove a chat from all your devices, select **Delete chat**, then **Delete**.

### Delete a downloaded model

1. In **Models** or **Other downloaded models**, select the delete icon next to the model.
2. Select **Delete**.

## On-device AI

1. Open [On-device AI](app:ai).
2. Select a tab: Redact, Emo, Voz, Uhm, or Clear.

### Redact personal data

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

### Suggest emoji

Emo suggests emoji for short text in 22 languages.

1. Open the [Emo](app:ai/emo) tab.
2. Type a short text, for example "Pay my bills".
3. Optional: select a skin tone.
4. Select an emoji to copy it.

### Transcribe speech

Voz turns speech into text in 25 European languages, with a start and end time for each word.

1. Open the [Voz](app:ai/voz) tab.
2. Drop an audio or video file, or select the drop zone to browse.
3. Select **Transcribe**.
4. Copy the transcript, or select **Download text** or **Download subtitles** to save a \`.txt\` or \`.srt\` file.

### Find filler words

Uhm finds "um", "uh", and "hmm" in a recording. It listens to the sound itself and needs no transcript. It is trained on English.

1. Open the [Uhm](app:ai/uhm) tab.
2. Drop an audio or video file.
3. Select a sensitivity:
   - **Strict** gives fewer false hits.
   - **Balanced** is the default.
   - **Sensitive** finds more fillers, with more false hits.
4. Select **Find filler words**.

**Result:** The page shows the number of fillers, the fillers per minute, and a table with the time of each filler.

### Clean up audio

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
| Chat on this device | 266 MB to 770 MB for each model | Browser storage (OPFS) |
| Redact | About 85 MB | Browser cache |
| Emo | About 70 MB | Browser cache |
| Voz | About 470 MB | Browser cache |
| Uhm | About 110 MB | Browser cache |
| Clear | About 85 MB | Browser cache |

The tool runtimes come from this site. The model weights come from Hugging Face. To remove the cached models of all tools, clear the site data for this app in your browser settings.

## Privacy and licences

- On-device AI processes text and audio in the browser. They do not leave the device.
- Chat on this device processes messages in the browser. Chat with an online API sends your messages and attachments to that service.
- Chats, saved prompts, and chat settings sync to your account. Attachment contents and API keys stay on this device.
- The model files download from Hugging Face.
- Redact, Emo, Voz, Uhm, and Clear use the Desert Ant Labs SDKs. The SDKs send device licence events to \`events.desertant.com\`. The Desert Ant Labs licence is free up to 100,000 monthly active devices.
- Each chat model has its own licence. The model list and the search results link to it.

## Troubleshooting

| Problem | Cause | Fix |
| --- | --- | --- |
| "Unable to load the model." | The network failed during the first download. | Check the connection and try again. |
| "This browser could not store the model." | The browser blocks storage, often in private browsing. | Use a normal window. |
| "Not enough memory on this device for this model." | The model is too large for the device. | Use a smaller chat model, or close other tabs. |
| "This is not a GGUF file." | The file is not a GGUF model, or it is damaged. | Use a \`.gguf\` file, and download it again if necessary. |
| "This model cannot read images or video." | The model has no vision projector. | Choose a model that reads images, or remove those files. |
| "The online API rejected the API key." | The key is wrong or has expired. | Check the key in **Model**, then select **Save**. |
| "The online API could not be reached." | The address is wrong, or a server on this device does not allow this site. | Check the address. For Ollama or LM Studio, allow this site as an origin. |
| "The online API refused the request." | The key cannot use this model, or the service limits free use. | Check the model name, or try again later. |
| "No text could be read from this PDF." | The PDF is a scan. | Use a PDF with text, or paste the text. |
| "Another task is still running." | A model loads or a reply streams. | Wait for it to finish, or select **Stop** or **Cancel**. |
| Chats do not show on your other devices. | The sync server does not know Chat yet. | Ask the administrator to deploy the Worker again. |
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
- [OpenRouter](https://openrouter.ai/)
- [Ollama](https://ollama.com/)
- [llama.cpp portable runtime](doc:ai-agent-operational-model-llama-cpp)
`;export{e as default};