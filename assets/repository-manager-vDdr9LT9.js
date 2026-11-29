var e=`---
title: Repository manager
summary: Keep notes, links, and tracks in one place, sync them to your devices, and move your records from a Repository Manager server one time.
category: Reference
order: 120
---

# Repository manager

Repository manager keeps your notes, nexuses, and vibrations, and syncs them to your devices. Use this article to add and find records, and to move your records from a Repository Manager server.

## Before you start

| Requirement | Details |
| --- | --- |
| Account | Sign in. Repository manager is a restricted tool. Every user has View and Edit permission by default. |
| Sync server | The administrator must deploy the Worker with Repository manager (\`npm run worker:deploy\`). Until then, your records stay on this device. |
| Import (optional) | The address of your Repository Manager server. The server must allow requests from this website (CORS). |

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

## Related links

- [On-device AI tools](doc:on-device-ai-tools)
- [Text and audio tools](doc:text-and-audio-tools)
`;export{e as default};