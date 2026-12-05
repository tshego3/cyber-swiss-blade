var e=`---
title: Repository manager
summary: Keep notes, links, and tracks in one place, play your tracks from YouTube, and move your records from a Repository Manager server one time.
category: Reference
order: 120
---

# Repository manager

Repository manager keeps your notes, nexuses, and vibrations, and syncs them to your devices. Use this article to add and find records, to play your vibrations as a playlist, and to move your records from a Repository Manager server.

## Before you start

| Requirement | Details |
| --- | --- |
| Account | Sign in. Repository manager is a restricted tool. Every user has View and Edit permission by default. |
| Sync server | The administrator must deploy the Worker with Repository manager (\`npm run worker:deploy\`). Until then, your records stay on this device. |
| Import (optional) | The address of your Repository Manager server. The server must allow requests from this website (CORS). |
| Playlist (optional) | A YouTube Data API v3 key from Google Cloud. It is free. See [Get a YouTube key](#get-a-youtube-key). |

## Record types

Each type has a tab. Every field is required.

| Tab | Fields | Example |
| --- | --- | --- |
| [Notes](app:repository) | Note (up to 100,000 characters) | A command, a snippet, or a reminder |
| [Nexuses](app:repository/nexuses) | Nexus, raw nexus | A link, and the raw text that you took it from |
| [Vibrations](app:repository/vibrations) | Track, artist, album | A track that you like |

Only you see your records. Administrators get the records of all users on their devices through sync, but the page shows only their own records.

## Add and change records

1. Open [Repository manager](app:repository), and select a tab.
2. Select **New note**, **New nexus**, or **New track**.
3. Fill in each field, then select the add button.

**Result:** The record shows at the top of the list, and syncs to your other devices.

- To find a record, type in the search field. The search looks in every field of the tab.
- To copy all the fields of a record, select the copy icon.
- To change a record, select the edit icon.
- To delete a record from all your devices, select the delete icon, then **Delete**.
- The list shows 30 records on each page. Use the arrows below the list to go to the next or previous page.

## Play your vibrations

The **Vibrations** tab plays your tracks as a playlist in the YouTube player. The app finds each track on YouTube one time, then syncs the match to your other devices.

1. Open [Vibrations](app:repository/vibrations).
2. Optional: type in the search field. The playlist uses only the tracks that the list shows.
3. Select **Play** to play the tracks in list order, or **Shuffle** to play them in random order.
4. If the app asks for a YouTube key, paste your key, then select **Save**.

**Result:** The app shows "Finding tracks on YouTube" while it searches. Then a player opens at the bottom of the screen. It plays the first track, then the others in order.

- To play from one track, select the play icon in its row. The player plays that track, then the tracks below it.
- The player takes 50 tracks at a time. To play other tracks, use the search field or **Shuffle**.
- The player stays on the screen and plays on while you use other tabs and tools.
- The list marks the track that plays with **Now playing**, or **Paused**. The player shows its name, its artist, and its place in the playlist.
- To make the player larger or smaller, select the arrow icon in the player.
- To stop the music, select the close icon in the player, or the stop icon in the playlist panel.
- If you sign out, the player closes.
- After the last track, the player stops. It does not start the playlist again.
- If you change the track or the artist of a record, the app finds the track again at the next play.

> **NOTE:** If the first track does not start, select play in the player one time. The browser can block sound that starts without a click, mostly on iPhone and iPad. The next tracks start without help.

> **TIP:** The app searches for the track and the artist, and finds only videos that YouTube lets other websites play. Sometimes YouTube finds a different version of the track. To make the search find another version, change the track or the artist of the record.

### Get a YouTube key

1. Open the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) page in Google Cloud, and select **Enable**. If Google asks for a project, make one.
2. Go to **APIs and services**, then **Credentials**, and select **Create credentials**, then **API key**.
3. If Google asks "What data will you be accessing?", select **Public data**. Do not select **User data**: it makes an OAuth client, not a key.
4. Edit the key. Under **Application restrictions**, select **Websites**, and add the address of this app, for example \`https://blade.eoifilms.co.za/*\`.
5. Under **API restrictions**, select **Restrict key**, then **YouTube Data API v3**, then **Save**.
6. In [Vibrations](app:repository/vibrations), select **YouTube key**, paste the key, then select **Save**.

**Result:** The next **Play** finds your tracks on YouTube. A new key can need 5 minutes before it works.

- If you run the app on your computer (\`npm run dev\`), also add \`http://localhost:5173/*\` to the websites of the key.
- The key syncs to your devices with your other records, so you add it one time.
- To change the key, select **YouTube key**, paste the new key, then select **Save**.
- To remove the key from all your devices, select **YouTube key**, clear the field, then select **Save**.
- Each search uses 100 of the 10,000 free units of a day, so the app can find about 100 new tracks each day. The app does not search again for a track that it found before.

### Privacy

| Part | What YouTube and Google get |
| --- | --- |
| Search | The track and artist of each new track, under the Google Cloud project of your key. |
| Player | The videos that you play, and your IP address. The player uses the privacy-enhanced mode, so the videos do not go into your YouTube history. |
| Key | The key is in your synced records. Administrators get the records of all users through sync, so they get your key too. |

## Import from a Repository Manager server

The import copies your records from a Repository Manager server (Express and MongoDB) into this app. It reads \`GET /api/notes\`, \`/api/nexuses\`, and \`/api/vibrations\`. It does not change the server.

1. Open [Repository manager](app:repository), and select **Import**.
2. In **Server address**, type the address of your server, for example \`https://your-server.example\`.
3. Select **Import**.

**Result:** A message shows how many records the app added for each type.

> **IMPORTANT:** You can import one time. After a successful import, the **Import** button goes away on all your devices.

| Rule | Details |
| --- | --- |
| All or nothing | The app reads all three lists first. If one list fails, the app imports nothing, and you can try again. |
| Empty server | If the server sends no records, the app imports nothing, and the import stays available. |
| Skipped records | The app skips a record with an empty field, or with a field over the length limit. The message shows how many. |
| Owner | The imported records belong to the user who imports them. If more people used the old server, one person imports. |
| No copies | Each record keeps the ID of the server record. Two devices that import at the same time do not make copies. |

## Troubleshooting

| Problem | Cause | Fix |
| --- | --- | --- |
| The page shows **Sign in**. | Repository manager needs an account. | Sign in. |
| "You do not have access to Repository manager" | None of your roles has View permission. | Ask an administrator to give one of your roles View permission. |
| Records do not show on your other devices. | The sync server does not know Repository manager yet. | Ask the administrator to deploy the Worker again. |
| "The server could not be reached. Check the address and its CORS settings." | The address is wrong, or the server does not allow this website. | Check the address. On the server, allow your website address in the CORS settings. |
| "The server has no list here." | The address does not point to a Repository Manager server. | Type the base address of the server, without \`/api/notes\`. |
| "The server sent no records. Nothing was imported." | The lists on the server are empty. | Check the server address. The import stays available. |
| The **Import** button does not show. | You imported already, on this device or on another device. | Add more records by hand with the new button. |
| "YouTube did not accept the key." | The key is wrong or deleted. | Make a new key, then paste it with **YouTube key** in Vibrations. |
| "YouTube refused the search." | The free units of the day are used up, or the key does not allow this website or the YouTube Data API. | Wait until the next day, or check the restrictions of the key. The tracks that the app found already still play. |
| "Add a YouTube key to find the tracks on YouTube." | Some tracks have no match yet, and you have no key. | Add the key. It syncs to your other devices. If you have View permission only, the key stays on the device where you add it. |
| The player shows "Video unavailable". | The owner of the video removed it, or blocked it in your country. | Select **Next** in the player. |
| The first track does not start. | The browser blocks sound that starts without a click. | Select play in the player one time. |
| The player plays a different version of the track. | YouTube found that version first. | Change the track or the artist of the record, then play it again. |
| "YouTube refused the search" on your computer only | The key does not allow \`http://localhost:5173\`. | Add \`http://localhost:5173/*\` to the websites of the key. |

## Related links

- [YouTube Data API: search](https://developers.google.com/youtube/v3/docs/search/list)
- [YouTube Data API: quota costs](https://developers.google.com/youtube/v3/determine_quota_cost)
- [YouTube: privacy-enhanced mode](https://support.google.com/youtube/answer/171780)
- [On-device AI tools](doc:on-device-ai-tools)
- [Text and audio tools](doc:text-and-audio-tools)
`;export{e as default};