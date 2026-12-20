---
title: Archive selected GitHub repositories
summary: List your active GitHub repositories, mark the ones to archive, and archive only those. You can unarchive a repository at any time.
category: DevOps and tools
order: 60
---

# Archive selected GitHub repositories

This guide makes a list of your active repositories in a text file. You mark the repositories to archive with `x`, then a script archives only the marked repositories. An archived repository stays on GitHub, but it is read-only.

> **NOTE:** In an archived repository, nobody can push code or change issues, pull requests, releases, or settings. Scheduled workflows stop. To change the repository again, unarchive it.

## Before you start

- A Mac with Terminal and `curl`.
- A GitHub account that owns the repositories. The list shows only repositories that your account owns and that are not archived.

## Get a GitHub token

1. Open <https://github.com/settings/tokens/new?scopes=repo&description=repo-archive>.
2. If GitHub asks, sign in.
3. Set **Expiration** to **7 days**.
4. Make sure that the **repo** box has a tick.
5. Scroll down and click **Generate token**.
6. Copy the token. It starts with `ghp_`.

## Make the list

1. Open Terminal: push **Cmd + Space**, type `Terminal`, then push **Return**.
2. Copy the script below into a text editor.
3. Replace `PASTE_YOUR_TOKEN_HERE` with your token. Keep the quotes.
4. Copy the full script, paste it into Terminal, then push **Return**.

```bash
{
TOKEN="PASTE_YOUR_TOKEN_HERE"
LIST="$HOME/Downloads/github-repos-archive.txt"
echo "# Put x between the brackets of each repo to archive, then save this file." > "$LIST"
page=1
while :; do
  rows=$(curl -fsS -H "Authorization: Bearer $TOKEN" "https://api.github.com/user/repos?affiliation=owner&per_page=100&page=$page" | grep -oE '"full_name": *"[^"]*"|"private": *(true|false)|"archived": *(true|false)' | sed -E 's/"full_name": *"([^"]*)"/\1/; s/"private": *true/private/; s/"private": *false/public/; s/"archived": *true/archived/; s/"archived": *false/active/' | paste - - -)
  [ -z "$rows" ] && break
  printf '%s\n' "$rows" | awk '$3 == "active" {printf "[ ] %-50s %s\n", $1, $2}' >> "$LIST"
  page=$((page + 1))
done
echo "Active repos found: $(grep -c '^\[ \]' "$LIST")"
open -e "$LIST"
}
```

**Result:** Terminal shows the number of active repositories, and the list opens in TextEdit. The file is `Downloads/github-repos-archive.txt`.

## Mark the repositories to archive

1. In TextEdit, put `x` between the brackets of each repository to archive.
2. Do not change the other lines.
3. Push **Cmd + S** to save the file.

Example:

```text
[x] your-name/old-test-project                         public
[ ] your-name/website                                  public
[x] your-name/temp-notes                               private
```

This example archives `old-test-project` and `temp-notes`. It does not change `website`.

## Archive the marked repositories

1. Copy the script below into a text editor.
2. Replace `PASTE_YOUR_TOKEN_HERE` with your token. Use the same token as before.
3. Copy the full script, paste it into Terminal, then push **Return**.
4. The script shows the marked repositories. Read the list carefully.
5. To continue, type `ARCHIVE` and push **Return**. To cancel, type anything else.

```bash
{
TOKEN="PASTE_YOUR_TOKEN_HERE"
LIST="$HOME/Downloads/github-repos-archive.txt"
marked=$(sed -nE 's/^\[ *[xX] *\] *([^ ]+).*/\1/p' "$LIST")
if [ -z "$marked" ]; then
  echo "No repos marked with x. Nothing archived."
else
  echo "Marked repos:"
  printf '%s\n' "$marked" | sed 's/^/  /'
  count=$(printf '%s\n' "$marked" | grep -c .)
  printf 'Type ARCHIVE to archive these %s repos: ' "$count"
  read -r answer < /dev/tty
  if [ "$answer" = "ARCHIVE" ]; then
    printf '%s\n' "$marked" | while read -r repo; do
      if curl -fsS -o /dev/null -X PATCH -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" -d '{"archived":true}' "https://api.github.com/repos/$repo"; then
        echo "Archived: $repo"
      else
        echo "FAILED: $repo"
      fi
    done
  else
    echo "Cancelled. Nothing archived."
  fi
fi
}
```

**Result:** Terminal shows `Archived: <repo>` for each archived repository. On GitHub, each archived repository shows a yellow banner.

## Unarchive a repository

Run this command in Terminal. Replace `PASTE_YOUR_TOKEN_HERE` with your token, and `your-name/repo-name` with the repository:

```bash
curl -fsS -o /dev/null -X PATCH -H "Authorization: Bearer PASTE_YOUR_TOKEN_HERE" -H "Accept: application/vnd.github+json" -d '{"archived":false}' https://api.github.com/repos/your-name/repo-name && echo "Unarchived"
```

You can also open the repository on GitHub, click **Settings**, and click **Unarchive this repository** in the **Danger Zone**.

## Remove the token

1. Close Terminal. This removes the token from the open session.
2. Open <https://github.com/settings/tokens> and click **Delete** next to `repo-archive`.

## Troubleshooting

| Problem | Cause | Fix |
| --- | --- | --- |
| `Active repos found: 0` | The token is wrong or has expired, or all your repositories are archived. | Make a new token and make the list again. |
| `curl: (22) ... 401` | The token is wrong. | Make sure that you copied the full token. |
| `FAILED: ...` with `403` | The token does not have the **repo** scope. | Make a new token with the **repo** box ticked. |
| `FAILED: ...` with `404` | The repository name in the list is wrong, or the repository is gone. | Make the list again. |

## Related links

- [Delete selected GitHub repositories](doc:delete-repos)
- [Remove releases, deployments, and packages from GitHub repositories](doc:clean-repos)
- [GitHub Docs: archiving repositories](https://docs.github.com/en/repositories/archiving-a-github-repository/archiving-repositories)
- [GitHub REST API: update a repository](https://docs.github.com/en/rest/repos/repos#update-a-repository)
