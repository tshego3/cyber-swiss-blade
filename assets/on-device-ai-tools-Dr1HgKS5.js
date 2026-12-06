var e=`---
title: On-device AI tools
summary: Chat with models, redact data, suggest emoji, transcribe, find filler words, clean audio, copy a voice, and describe photos with Chat and On-device AI.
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

Open [Chat](app:chat). The chat uses the full width of the page. The bar above the chat has these controls:

| Control | What it does |
| --- | --- |
| History icon | Opens the list of your chats. Select a chat to continue it. |
| New chat icon | Starts a new chat. |
| Model button | Shows the current model, or **Choose a model**. Select it to choose a model or set up an online API. |
| Prompts icon | Opens your saved prompts. |
| Settings icon | Opens the chat settings. |
| Download icon | Saves the chat as a Markdown file. |
| Delete icon | Deletes the chat. |

### Choose a model on this device

1. Select the model button, then select **This device**.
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

1. Select the model button, then select **Online API**.
2. In **Service**, select a service, or select **Other OpenAI-compatible API**.
3. If the service needs one, type your **API key**.
4. In **Model**, choose a model from the list. The list comes from the service and loads when you choose the service. To load it again, for example after you add a key, select the refresh icon.
5. If the model is not in the list, choose **Other (type a name)** and type the model name.
6. Select **Save**.

The app does not choose a model for you. Chat starts only after you choose one. The service starts on OpenRouter. Choose another service on purpose.

The list shows free services first.

| Service | Cost | API key | Model list | Route |
| --- | --- | --- | --- | --- |
| Prexzy | Free | Not used | One model | Direct |
| OpenRouter | Free models with a free key | An OpenRouter API key | Free models first, marked **Free** | Direct |
| Hugging Face Inference | Small free monthly credit | A fine-grained token with **Make calls to Inference Providers**. A read token does not work. | Free models first, marked **Free** | Direct |
| NVIDIA NIM | Free credits | An API key from build.nvidia.com | Loads without a key | Through your sync server |
| Ollama Cloud | Free tier | An Ollama API key | Loads without a key | Through your sync server |
| OpenAI | Paid | An OpenAI API key | Needs the key | Direct |
| Ollama on this device | Free | Not used | Your installed models | Direct |
| LM Studio on this device | Free | Not used | Your loaded models | Direct |

If a service says that you have no credit, add credit, or choose another model or service. OpenRouter and Hugging Face mark their free models with **Free**. Prexzy needs no key, but read the warning below first.

> **WARNING:** Prexzy is a free third-party service. Chat puts your messages in the web address, and the service may log them. Do not send personal or confidential data. Prexzy cannot read images or video. Long chats are cut to the most recent part, and the cut is shorter for Chinese, Japanese, and other non-Latin text.

> **NOTE:** Pollinations is not available. It accepts requests from a browser only after a bot check, which an app cannot complete.

Below the API key, the dialog shows what kind of key the service needs and a **Get a key** link.

Direct services get your messages straight from your browser. NVIDIA NIM and Ollama Cloud do not accept requests from a browser, so your sync server passes those requests on. It checks that you are signed in, sends the request only to that service, and stores neither the key nor the messages.

The API key stays on this device and never syncs. To remove it, select **Forget key**.

If you use Ollama or LM Studio, allow this site as an origin. For Ollama, set the \`OLLAMA_ORIGINS\` environment variable to this site's address, then restart Ollama. For LM Studio, turn on CORS in the server settings.

### Send a message

1. Type your message.
2. Optional: select the paperclip icon to attach files.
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

1. Select the prompts icon.
2. To save a prompt, type a **Name** and the **Prompt**, then select **Save prompt**.
3. Next to a saved prompt, select **Insert** to add it to your message, or **Use as system prompt**.

Saved prompts sync to your other devices.

### Change the settings

Select the settings icon, change the settings, then select **Save**. The settings sync to your other devices.

| Setting | Range | Default | Effect |
| --- | --- | --- | --- |
| System prompt | Any text | You are a helpful assistant. | Tells the model how to behave. Leave it empty to send no system prompt. |
| Temperature | 0 to 2 | 0.7 | Lower values give more focused replies. Higher values give more varied replies. |
| Maximum reply length | 16 to 4096 tokens | 1024 | Stops a reply at this length. |

The context window of a model on this device is 4096 tokens, or less if the model supports less.

### Manage chats

- Chats save as you go and sync to your other devices. To continue a chat, select the history icon, then select the chat. Chat shows only your own chats.
- A saved message keeps at most 100,000 characters. The model still gets the full text when you send it.
- To start again, select the new chat icon (**+**).
- To save a chat as a Markdown file, select the download icon. The file does not include the reasoning.
- To remove a chat from all your devices, select the delete icon, then **Delete**.

### Delete a downloaded model

1. In **Models** or **Other downloaded models**, select the delete icon next to the model.
2. Select **Delete**.

## On-device AI

1. Open [On-device AI](app:ai).
2. Select a tab: Redact, Emo, Voz, Uhm, Clear, Voice, or Vision.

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

### Speak text in a copied voice

Voice speaks your text in the voice of a short recording. It uses Pocket TTS by Kyutai, and it speaks English only.

1. Open the [Voice](app:ai/voice) tab.
2. Add the reference voice. Do one of these:
   - Drop an audio file of the voice, or select the drop zone to browse.
   - Select **Record**, and read a sentence or two in a quiet room. The recording stops after 10 seconds, or when you select **Stop recording**.
3. Select **I am this speaker, or the speaker gave me permission to copy their voice.**
4. In **What the voice says**, type the text. You can type up to 1,000 characters.
5. Select **Speak**.

**Result:** The page shows "Reading the reference voice", then "Speaking" with a percentage. Then a player plays the speech, with its duration and speed.

- To save the speech, select **Download voice-ai.wav**. The file is a 24 kHz mono WAV file.
- To stop a long text, select **Stop**.
- The tool reads the same reference voice one time. If you add another voice, the next **Speak** reads the new one.

| For a good copy | Details |
| --- | --- |
| Length | 2 to 10 seconds of speech. The tool uses the first 10 seconds. |
| Sound | One person, in a quiet room, without music or echo. |
| Text | Full sentences with punctuation. The tool speaks each sentence, with a short pause between them. |

> **WARNING:** Copy only your own voice, or a voice whose speaker gave you permission. The Kyutai licence forbids voice copies without consent, and copies that deceive people or seem to be real recordings of a real person. When you share the audio, say that AI made it.

### Describe a photo

Vision describes a photo, finds and outlines objects, and reads text. It uses Mirage by Cactus, a small model of 51 million parameters.

1. Open the [Vision](app:ai/vision) tab.
2. Drop a photo, or select the drop zone to browse.
3. In **Find**, select **Everything**, **Objects**, or **Text**.
4. In **Language of the description**, select English, German, French, Spanish, Italian, Dutch, or Polish.
5. Select **Analyse image**.

**Result:** The photo shows a box and an outline around each object, and a dashed box around each line of text. Below the photo:

| Part | What it shows |
| --- | --- |
| Scene | Tags such as the setting, weather, season, and lighting |
| Objects | Each object with its number, details (position, color, posture), and confidence |
| Relations | How the objects relate, for example "bear standing on snow" |
| Text | Each line of text that the model read, with its confidence |
| Model notes | The reasoning of the model |

- To copy the text that the model read, select **Copy text**.
- To save the full result, select **Download JSON**. Boxes and outlines use a scale of 0 to 1,000 on each side of the image.
- The tool turns photos upright, and makes large photos smaller (1,536 pixels on the long side) before it reads them.
- While the tool analyses a photo, **Analyse image** is off. If you drop another photo, the tool shows the new photo and ignores the result of the old one.

> **NOTE:** Mirage is a small model. It can name an animal or an object wrongly, and its notes are guesses. It reads Latin script only. Check the result before you use it.

## Downloads and storage

| Tool | First download | Where it is stored |
| --- | --- | --- |
| Chat on this device | 266 MB to 770 MB for each model | Browser storage (OPFS) |
| Redact | About 85 MB | Browser cache |
| Emo | About 70 MB | Browser cache |
| Voz | About 470 MB | Browser cache |
| Uhm | About 110 MB | Browser cache |
| Clear | About 85 MB | Browser cache |
| Voice | About 146 MB | Browser cache (\`voice-models-pocket-tts-v1\`) |
| Vision | About 23 MB | Browser cache (\`vision-models-mirage-v1\`) |

The tool runtimes come from this site. The model weights come from Hugging Face. To remove the cached models of all tools, clear the site data for this app in your browser settings.

## Privacy and licences

- On-device AI processes text and audio in the browser. They do not leave the device.
- Chat on this device processes messages in the browser. Chat with an online API sends your messages and attachments to that service.
- Chats, saved prompts, and chat settings sync to your account. Attachment contents and API keys stay on this device.
- The model files download from Hugging Face.
- Redact, Emo, Voz, Uhm, and Clear use the Desert Ant Labs SDKs. The SDKs send device licence events to \`events.desertant.com\`. The Desert Ant Labs licence is free up to 100,000 monthly active devices.
- Each chat model has its own licence. The model list and the search results link to it.
- Vision uses Mirage and the Cactus engine (version 4.2.2), both licensed Apache-2.0. The engine and the model download from Hugging Face at fixed versions, and the app checks each file against a fixed SHA-256 before it runs. The photo stays on the device.
- Voice uses Pocket TTS by Kyutai, licensed CC BY 4.0, in the int8 ONNX version by KevinAHM. The model files download from that Hugging Face Space, pinned to one version. The reference voice and the text stay on the device.

## Troubleshooting

| Problem | Cause | Fix |
| --- | --- | --- |
| "Unable to load the model." | The network failed during the first download. | Check the connection and try again. |
| "This browser could not store the model." | The browser blocks storage, often in private browsing. | Use a normal window. |
| "This browser cannot open its model storage now" shows above the models. | Safari cannot open its file storage in Private Browsing, or when the disk is almost full. Downloaded models do not show, and a download may fail. | Use a normal window, or free disk space and reload the page. Online APIs still work. |
| "Not enough memory on this device for this model." | The model is too large for the device. | Use a smaller chat model, or close other tabs. |
| "This is not a GGUF file." | The file is not a GGUF model, or it is damaged. | Use a \`.gguf\` file, and download it again if necessary. |
| "This model cannot read images or video." | The model has no vision projector. | Choose a model that reads images, or remove those files. |
| "The online API rejected the API key." | The key is wrong or has expired. | Select the model button, check the key, then select **Save**. |
| "The online API did not answer, or refused the request without saying why." | The address is wrong, the key has the wrong permissions, or a server on this device does not allow this site. Hugging Face rejects a read token this way. | Check the address and the key. For Hugging Face, make a fine-grained token with **Make calls to Inference Providers**. For Ollama or LM Studio, allow this site as an origin. |
| "This account has no credit for this model." | The free or paid credit is used up. | Add credit, or choose another model or service. On OpenRouter and Hugging Face, choose a model marked **Free**. |
| "Sign in to the sync server to use this service." | NVIDIA NIM and Ollama Cloud go through the sync server. | Sign in, and make sure that the server address is set. |
| "Your session with the sync server has ended. Sign in again." | NVIDIA NIM and Ollama Cloud need a valid sign-in, and the session ended. | Sign in again. Your API key is fine. |
| "This chat is too large to send." | The chat, with its documents and images, is larger than the sync server accepts (8 MB). | Start a new chat, or send fewer or smaller attachments. |
| "The online API refused the request." | The key cannot use this model, or the service limits free use. | Check the model name, or try again later. |
| "No text could be read from this PDF." | The PDF is a scan. | Use a PDF with text, or paste the text. |
| "Another task is still running." | A model loads or a reply streams. | Wait for it to finish, or select **Stop** or **Cancel**. |
| Chats do not show on your other devices. | The sync server does not know Chat yet. | Ask the administrator to deploy the Worker again. |
| "This file could not be read as audio." | The browser cannot decode the file. | Convert the file to WAV or MP3. |
| The chat replies slowly. | The browser has no WebGPU, so the model runs on the CPU. | Use a current Chrome, or a smaller model. |
| A model downloads again after a reload. | The browser cleared its storage. | Use a normal window, and do not clear site data. |
| "The browser did not allow the microphone." | The microphone permission is off for this site. | Allow the microphone in the site settings, or drop an audio file. |
| "No microphone was found." | The device has no microphone, or the browser cannot see it. | Connect a microphone, or drop an audio file. |
| "The microphone is in use by another app, or could not start." | Another app holds the microphone. | Close the other app, or drop an audio file. |
| "The reference voice is 1.2 s long." | The recording is too short to copy the voice. | Use at least 2 seconds of speech. |
| The copied voice sounds different from the speaker. | The reference has noise, music, or more than one person. | Record again in a quiet room, with one person, for 5 to 10 seconds. |
| "This file is not an image." | The file is a document, audio, or video, not a photo. | Drop a JPEG, PNG, or WebP file. |
| "This file could not be read as an image." | The browser cannot open this image format. | Use a JPEG, PNG, or WebP file. |
| Vision names an object wrongly. | Mirage is a small model. | Check the result. Try a clearer or closer photo. |
| Voice speaks slowly. | The model runs on one CPU core in the browser. | Use shorter text. A fast computer speaks at about real time. |

## Related links

- [Desert Ant Labs Clear](https://desertant.com/models/clear/)
- [Desert Ant Labs Emo](https://desertant.com/models/emo/)
- [Desert Ant Labs Redact](https://desertant.com/models/redact/)
- [Desert Ant Labs Uhm](https://desertant.com/models/uhm/)
- [Desert Ant Labs Voz](https://desertant.com/models/voz/)
- [Desert Ant Labs licence](https://license.desertant.com/)
- [wllama on GitHub](https://github.com/ngxson/wllama)
- [Cactus Mirage](https://huggingface.co/Cactus-Compute/mirage)
- [Cactus on GitHub](https://github.com/cactus-compute/cactus)
- [Kyutai Pocket TTS](https://huggingface.co/kyutai/pocket-tts)
- [Pocket TTS in the browser, by KevinAHM](https://huggingface.co/spaces/KevinAHM/pocket-tts-web)
- [OpenRouter](https://openrouter.ai/)
- [Ollama](https://ollama.com/)
- [llama.cpp portable runtime](doc:ai-agent-operational-model-llama-cpp)
`;export{e as default};