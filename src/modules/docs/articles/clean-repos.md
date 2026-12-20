---
title: Remove releases, deployments, and packages from GitHub repositories
summary: Delete the releases, deployments, and packages of the GitHub repositories you mark, and hide those sections on the repository page.
category: DevOps and tools
order: 70
---

# Remove releases, deployments, and packages from GitHub repositories

This guide makes a list of your active repositories in a text file. You mark repositories with `x`, then a script deletes their releases, makes their deployments inactive and deletes them, and deletes their packages. To only hide the **Releases**, **Deployments**, and **Packages** sections on a repository page, see [Hide the sections](#hide-the-sections).

The script can also delete the git tags of the releases and the deployment environments. It keeps them unless you change their lines to `yes`.

> **WARNING:** You cannot restore a deleted release, tag, deployment, or environment. An environment has its own secrets and protection rules, and these go too. You can restore a deleted package for 30 days.

## Before you start

- A Mac with macOS 12 or later, Terminal, and `curl`. The script reads the GitHub replies with `plutil`, which is part of macOS.
- A GitHub account that owns the repositories. The list shows only repositories that your account owns and that are not archived. GitHub does not let you change an archived repository.
- The script deletes only packages that your account owns and that are linked to a marked repository.

## Get a GitHub token

1. Open <https://github.com/settings/tokens/new?scopes=repo,read:packages,delete:packages&description=repo-clean>.
2. If GitHub asks, sign in.
3. Set **Expiration** to **7 days**.
4. Make sure that the **repo**, **read:packages**, and **delete:packages** boxes have a tick.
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
LIST="$HOME/Downloads/github-repos-clean.txt"
echo "# Put x between the brackets of each repo to clean, then save this file." > "$LIST"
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

**Result:** Terminal shows the number of active repositories, and the list opens in TextEdit. The file is `Downloads/github-repos-clean.txt`.

## Mark the repositories to clean

1. In TextEdit, put `x` between the brackets of each repository to clean.
2. Do not change the other lines.
3. Push **Cmd + S** to save the file.

Example:

```text
[x] your-name/old-test-project                         public
[ ] your-name/website                                  public
[x] your-name/temp-notes                               private
```

This example cleans `old-test-project` and `temp-notes`. It does not change `website`.

## Remove the releases, deployments, and packages

1. Copy the script below into a text editor.
2. Replace `PASTE_YOUR_TOKEN_HERE` with your token. Use the same token as before.
3. Set each type to `yes` (remove) or `no` (keep). The table after the script tells what each type does.
4. Copy the full script, paste it into Terminal, then push **Return**.
5. The script shows the marked repositories. Read the list carefully.
6. To continue, type `REMOVE` and push **Return**. To cancel, type anything else.

```bash
{
TOKEN="PASTE_YOUR_TOKEN_HERE"
RELEASES=yes
TAGS=no
DEPLOYMENTS=yes
ENVIRONMENTS=no
PACKAGES=yes
LIST="$HOME/Downloads/github-repos-clean.txt"
API="https://api.github.com"
H1="Authorization: Bearer $TOKEN"
H2="Accept: application/vnd.github+json"
j() { plutil -extract "$1" raw -o - - 2>/dev/null; }
marked=$(sed -nE 's/^\[ *[xX] *\] *([^ ]+).*/\1/p' "$LIST")
if [ -z "$marked" ]; then
  echo "No repos marked with x. Nothing removed."
else
  echo "Marked repos:"
  printf '%s\n' "$marked" | sed 's/^/  /'
  count=$(printf '%s\n' "$marked" | grep -c .)
  printf 'Type REMOVE to clean these %s repos: ' "$count"
  read -r answer < /dev/tty
  if [ "$answer" = "REMOVE" ]; then
    pkgs=""
    if [ "$PACKAGES" = "yes" ]; then
      for type in npm maven rubygems docker nuget container; do
        page=1
        while :; do
          json=$(curl -fsS -H "$H1" -H "$H2" "$API/user/packages?package_type=$type&per_page=100&page=$page")
          i=0
          while name=$(printf '%s' "$json" | j "$i.name"); do
            linked=$(printf '%s' "$json" | j "$i.repository.full_name")
            [ -n "$linked" ] && pkgs="$pkgs$linked $type $(printf '%s' "$name" | sed 's#/#%2F#g')"$'\n'
            i=$((i + 1))
          done
          [ "$i" -lt 100 ] && break
          page=$((page + 1))
        done
      done
    fi
    while read -r repo; do
      echo "$repo"
      if [ "$RELEASES" = "yes" ]; then
        n=0
        t=0
        while :; do
          json=$(curl -fsS -H "$H1" -H "$H2" "$API/repos/$repo/releases?per_page=100")
          before=$n
          i=0
          while url=$(printf '%s' "$json" | j "$i.url"); do
            tag=$(printf '%s' "$json" | j "$i.tag_name")
            if curl -fsS -o /dev/null -X DELETE -H "$H1" -H "$H2" "$url"; then
              n=$((n + 1))
              if [ "$TAGS" = "yes" ]; then
                if curl -fsS -o /dev/null -X DELETE -H "$H1" -H "$H2" "$API/repos/$repo/git/refs/tags/$tag"; then t=$((t + 1)); else echo "  FAILED: tag $tag"; fi
              fi
            else
              echo "  FAILED: $url"
            fi
            i=$((i + 1))
          done
          [ "$n" -eq "$before" ] && break
        done
        echo "  Releases deleted: $n"
        [ "$TAGS" = "yes" ] && echo "  Tags deleted: $t"
      fi
      if [ "$DEPLOYMENTS" = "yes" ]; then
        n=0
        while :; do
          json=$(curl -fsS -H "$H1" -H "$H2" "$API/repos/$repo/deployments?per_page=100")
          before=$n
          i=0
          while url=$(printf '%s' "$json" | j "$i.url"); do
            curl -fsS -o /dev/null -X POST -H "$H1" -H "$H2" -d '{"state":"inactive"}' "$url/statuses"
            if curl -fsS -o /dev/null -X DELETE -H "$H1" -H "$H2" "$url"; then n=$((n + 1)); else echo "  FAILED: $url"; fi
            i=$((i + 1))
          done
          [ "$n" -eq "$before" ] && break
        done
        echo "  Deployments deleted: $n"
      fi
      if [ "$ENVIRONMENTS" = "yes" ]; then
        n=0
        json=$(curl -fsS -H "$H1" -H "$H2" "$API/repos/$repo/environments?per_page=100" 2>/dev/null)
        i=0
        while name=$(printf '%s' "$json" | j "environments.$i.name"); do
          enc=$(printf '%s' "$name" | sed 's#%#%25#g; s#/#%2F#g; s# #%20#g')
          if curl -fsS -o /dev/null -X DELETE -H "$H1" -H "$H2" "$API/repos/$repo/environments/$enc"; then n=$((n + 1)); else echo "  FAILED: environment $name"; fi
          i=$((i + 1))
        done
        echo "  Environments deleted: $n"
      fi
      if [ "$PACKAGES" = "yes" ]; then
        n=0
        while read -r linked type name; do
          [ "$linked" = "$repo" ] || continue
          if curl -fsS -o /dev/null -X DELETE -H "$H1" -H "$H2" "$API/user/packages/$type/$name"; then n=$((n + 1)); else echo "  FAILED: package $type/$name"; fi
        done <<< "$pkgs"
        echo "  Packages deleted: $n"
      fi
    done <<< "$marked"
  else
    echo "Cancelled. Nothing removed."
  fi
fi
}
```

| Type | `yes` does this |
| --- | --- |
| `RELEASES` | Deletes each release and its files. |
| `TAGS` | Deletes the git tag of each release that the script deletes. Works only with `RELEASES=yes`. |
| `DEPLOYMENTS` | Makes each deployment inactive, then deletes it. GitHub deletes only inactive deployments, unless the repository has one deployment. |
| `ENVIRONMENTS` | Deletes each environment, with its secrets and protection rules. |
| `PACKAGES` | Deletes each package that your account owns and that is linked to the repository. |

**Result:** Terminal shows each marked repository with the number of deleted items of each type.

## Hide the sections

To hide the **Releases**, **Deployments**, and **Packages** sections on a repository page, do these steps for each repository. This does not delete anything. You must be the owner or an admin of the repository.

1. Open the repository on GitHub.
2. In the right column, click the gear icon next to **About**.
3. In the dialog, find the home page options and remove the ticks from **Releases**, **Packages**, and **Deployments**.
4. Click **Save changes**.

## Remove the token

1. Close Terminal. This removes the token from the open session.
2. Open <https://github.com/settings/tokens> and click **Delete** next to `repo-clean`.

## Troubleshooting

| Problem | Cause | Fix |
| --- | --- | --- |
| `Active repos found: 0` | The token is wrong or has expired, or all your repositories are archived. | Make a new token and make the list again. |
| `curl: (22) ... 401` | The token is wrong. | Make sure that you copied the full token. |
| `curl: (22) ... 403` on a package list | The token does not have the **read:packages** scope. | Make a new token with all 3 boxes ticked. |
| `FAILED: ...` with `403` | The token does not have the **repo** or **delete:packages** scope, or the repository is archived. | Make a new token with all 3 boxes ticked. Unarchive the repository first. |
| `FAILED: package ...` for a public package | GitHub does not let you delete a public package if a version has more than 5,000 downloads. | Contact GitHub Support. |
| `FAILED: .../deployments/...` with `422` | GitHub did not make the deployment inactive. | Run the script again. |
| `plutil: ... raw` error, or every count is `0` | macOS is older than version 12. `plutil` cannot write `raw` values. | Update macOS. |
| New deployments come back | GitHub Pages or a workflow makes a deployment on each push. | Turn off GitHub Pages in **Settings > Pages**, or change the workflow. |
| You deleted the wrong package | | On GitHub, click your profile picture, then **Settings** > **Packages**. Under **Deleted Packages**, click **Restore** next to the package. You can do this for 30 days. |

## Related links

- [Archive selected GitHub repositories](doc:archive-repos)
- [Delete selected GitHub repositories](doc:delete-repos)
- [GitHub REST API: releases](https://docs.github.com/en/rest/releases/releases)
- [GitHub REST API: deployments](https://docs.github.com/en/rest/deployments/deployments)
- [GitHub REST API: packages](https://docs.github.com/en/rest/packages/packages)
- [GitHub Docs: restore a deleted package](https://docs.github.com/en/packages/learn-github-packages/deleting-and-restoring-a-package)
