var e=`---
title: Text and audio tools
summary: Join lines, count characters and words, and cut audio files to the part you need, on this device and without an account.
category: Reference
order: 110
---

# Text and audio tools

Text tools and Audio trimmer work on this device, without an account and without the internet. Use this article to learn what each tool does and how to read its results.

## Before you start

| Requirement | Details |
| --- | --- |
| Browser | A current Chrome, Edge, Safari, or Firefox. Chrome and Safari (WebKit) are tested. |
| Audio files | Up to 300 MB. Any format that the browser can play, for example WAV, MP3, M4A, or OGG. |

## Join lines

1. Open [Text tools](app:text).
2. Type or paste text with line breaks.
3. Select a separator: **Space**, **Comma**, or **Nothing**.
4. Select the copy icon to copy the output.

Blank lines are left out, so the output has no double separators.

## Count text

1. Open the [Count](app:text/count) tab.
2. Type or paste text.

**Result:** The counts change as you type.

| Count | What it counts |
| --- | --- |
| Characters | Every character that you see, spaces, tabs, and line breaks included. An emoji such as a thumbs-up with a skin tone counts as 1. A Windows line break counts as 1. |
| Without whitespace | Characters, without spaces, tabs, and line breaks. |
| Whitespace | Spaces, tabs, and line breaks. |
| Words | Words in any language, found by the browser. |
| Lines | Lines, including a last line without a line break. |
| UTF-8 bytes | The size of the text when it is saved as UTF-8. |
| JS length | UTF-16 code units, the same as \`String.length\` in JavaScript and \`string.Length\` in C#. Use it for limits that count code units. |

## Trim an audio file

1. Open [Audio trimmer](app:audio).
2. Drop an audio file on the drop zone, or select the drop zone to browse.
3. Set the part to keep in one of these ways:
   - Select the waveform. The nearest marker moves to that point.
   - Move the **Start** and **End** sliders.
   - Type a **Start time** and an **End time**, for example \`30\`, \`0:30\`, or \`1:02:03.5\`.
4. Optional: select **Play selection** to listen. Select **Stop** to stop.
5. Select **Download trimmed file**.

**Result:** The browser saves a file named like \`song-trimmed.wav\`, and the page shows its length and size.

| Input | Output |
| --- | --- |
| WAV | A WAV file with the same format, bit depth, sample rate, and channels. The tool copies the samples without re-encoding, so the quality does not change. |
| MP3, M4A, OGG, and other formats | A 16-bit WAV file. The browser decodes the file first, at its own sample rate. |

## Troubleshooting

| Problem | Cause | Fix |
| --- | --- | --- |
| "This file could not be read as audio." | The browser cannot decode the file. | Convert the file to WAV or MP3. |
| "Enter a time such as 90, 1:30, or 1:02:03.5." | The time has a wrong format, or the seconds are 60 or more. | Type seconds, or minutes and seconds with a colon. |
| **Play selection** is not available. | The browser could not decode the file, but it is a WAV file that the tool can cut. | Download the trimmed file and play it in another app. |
| The output file is large. | WAV files are not compressed. | Convert the trimmed file to MP3 in another app if you need a smaller file. |

## Related links

- [On-device AI tools](doc:on-device-ai-tools)
`;export{e as default};