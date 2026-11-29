var e=`---
title: colibri local coding model on an Apple M4 with 16 GB
summary: Install colibri and the Qwen3-Coder-30B-A3B model on a 16 GB Apple M4 Mac, and connect it to VS Code through Cline.
category: AI and design
order: 140
---

# colibri local coding model on an Apple M4 with 16 GB

This guide installs colibri on a Mac with an Apple M4 chip, 16 GB of RAM, and a 250 GB SSD. colibri runs an AI model on your Mac, not on the internet. You install one coding model and connect it to VS Code, so the model can help you with your code.

> **NOTE:** All speed and RAM values in this article come from the [colibri documentation](https://github.com/JustVugg/colibri). Nobody measured them on an M4 with 16 GB.

## Before you start

- An internet connection for the download.
- 22 GB or more of free disk space, plus space for your projects.
- VS Code, from <https://code.visualstudio.com>.

## Terms

| Term | Meaning |
| --- | --- |
| Terminal | The macOS application where you type commands. To open it, push **Cmd + Space**, type \`Terminal\`, then push **Return**. |
| Command | A line of text in a code box. Copy it into Terminal, then push **Return**. |
| Model | The AI. It is a set of files on your disk. |
| Server | The colibri program that runs the model. VS Code sends your questions to it. |
| Token | A small part of a word. tok/s is tokens for each second. More tok/s gives faster replies. |
| Context window | The maximum text that the model can read in one conversation, including your code. |

## The model: Qwen3-Coder-30B-A3B

The model writes and explains code. It can use tools in VS Code extensions. The download size is 19.4 GB.

The documentation gives two RAM values, 8 GB and 18 GB:

| Free RAM for the model | Result |
| --- | --- |
| Less than 8 GB | The model does not start. |
| 8 GB to 18 GB | The model runs, but slower. colibri cannot keep all of the model in RAM, so it reads some parts from the disk. |
| 18 GB or more | The model runs at the documented speed. |

Your Mac has 16 GB, and macOS, VS Code, and your browser also use this RAM. Thus the model runs on your Mac, but slower than the documented speed. Do not use the larger models in the colibri list. They need too much RAM for this Mac.

## Check the disk space

\`\`\`bash
df -h ~
\`\`\`

**Result:** The value in the \`Avail\` column is \`22G\` or more.

## Install the tools

1. Check for Homebrew (a tool that installs other tools):
   \`\`\`bash
   brew --version
   \`\`\`
   If you see \`command not found\`, go to <https://brew.sh> and do the instructions on that page.
2. Install the Apple developer tools:
   \`\`\`bash
   xcode-select --install
   \`\`\`
   A window opens. Click **Install** and wait until it is complete.
3. Install the other tools:
   \`\`\`bash
   brew install libomp git python
   \`\`\`
4. Check the Python version:
   \`\`\`bash
   python3 --version
   \`\`\`
   **Result:** The version is 3.10 or higher.

## Download colibri

\`\`\`bash
git clone https://github.com/JustVugg/colibri
cd colibri
\`\`\`

> **NOTE:** Run all the next commands in the \`colibri\` folder. If you open a new Terminal window, type \`cd colibri\` first.

## Install the model

\`\`\`bash
./start-here.sh --model qwen3-coder-30b --no-start --no-browser
\`\`\`

colibri builds its program for your Mac. Then it downloads the model to \`~/colibri-models/qwen3-coder-30b\`. This can take a long time. If the download stops, run the same command again. It continues from where it stopped.

## Start the server

\`\`\`bash
c/coli serve --model ~/colibri-models/qwen3-coder-30b --cap 32
\`\`\`

- \`--cap 32\` makes colibri use less RAM, so more RAM stays free for VS Code and your other tools. The documentation gives 6.5 GB of RAM with \`--cap 32\`.
- Keep this Terminal window open. If you close it, the server stops.
- Wait for a line similar to \`[gateway] 65536 tokens of context\`. Write down this number. You need it when you [connect VS Code](#connect-vs-code). Your number can be different.

## Test the server

1. Open a second Terminal window and type \`cd colibri\`.
2. Run this command:
   \`\`\`bash
   curl http://127.0.0.1:8000/v1/chat/completions \\
     -H 'Content-Type: application/json' \\
     -d '{"model":"qwen3-coder-30b-a3b-colibri","messages":[{"role":"user","content":"hi"}]}'
   \`\`\`
   **Result:** The output includes a reply from the model. The first reply can take some time.

## Connect VS Code

1. In VS Code, click the **Extensions** icon on the left side (four squares).
2. Type \`Cline\` and click **Install**.
3. Open Cline, then open its settings.
4. Enter these values:

| Setting | Value |
| --- | --- |
| API Provider | \`OpenAI Compatible\` |
| Base URL | \`http://127.0.0.1:8000/v1\` |
| API Key | \`local\` (colibri does not check the key, but Cline needs a value) |
| Model ID | \`qwen3-coder-30b-a3b-colibri\` |
| Context window (if Cline shows this field) | The number from [Start the server](#start-the-server) |

> **CAUTION:** Do not enter a context window that is larger than the number from the server. If you do, Cline can stop with an error.

## Daily use

| Task | Action |
| --- | --- |
| Start | Open Terminal, type \`cd colibri\`, then run the command from [Start the server](#start-the-server). |
| Stop | Push **Ctrl + C** in the server Terminal window. |
| Update | Stop the server, then run \`git pull\` and \`./start-here.sh --no-start --no-browser\`. |
| Uninstall | See [Uninstall colibri](#uninstall-colibri). |

## What to expect

- The model runs on the CPU of your Mac. It is slower than an online AI service.
- The first question in Cline is the slowest, because Cline first sends approximately 5,500 tokens of instructions. This can take some minutes. Cline can look stopped, but it is not. Wait.
- The next questions are faster.
- Ask short, specific questions, for example "Explain this function." Long tasks with many steps are very slow.
- If your Mac becomes slow, open **Activity Monitor** and click **Memory**. If the **Memory Pressure** graph is yellow or red, close applications that you do not use.

## Uninstall colibri

colibri has no uninstall command. This script stops the server and deletes all the files that colibri makes. It runs in the macOS Terminal.

The script deletes these items:

| Item | Location |
| --- | --- |
| The colibri folder and its built program | The folder of the \`launcher\` in \`setup.json\`, else \`~/colibri\` (change it with \`--repo\`) |
| The models | \`~/colibri-models\`, and the model folder in \`setup.json\` if it is in a different location |
| The configuration and the logs | \`~/Library/Application Support/colibri\` (or \`$COLI_SETUP_HOME\`) |
| The benchmark cache | \`~/.cache/colibri\` |
| The temporary files | \`coli-serve-*\`, \`coli-v4-prompt-*\`, \`coli-doc-*\`, and \`colibri-tui-server.log\` in \`$TMPDIR\` |
| A manual \`make install\` | \`/usr/local/bin/coli\`, \`/usr/local/libexec/colibri\`, and the same paths in \`~/.local\` |

The script keeps Homebrew, git, Python, the Apple developer tools, and VS Code. Other software can use them.

| Option | Result |
| --- | --- |
| \`--repo PATH\` | Use this colibri folder. |
| \`--cline\` | Also remove the Cline extension and its settings from VS Code. |
| \`--brew\` | Also remove the Homebrew package \`libomp\`, if no other Homebrew package needs it. |
| \`--dry-run\` | Show the items and their size. Delete nothing. |
| \`--yes\` | Do not ask for confirmation. |

1. Save the script below as \`uninstall-colibri.sh\` in your home folder.
2. Make the script executable:
   \`\`\`bash
   chmod +x ~/uninstall-colibri.sh
   \`\`\`
3. Show what the script deletes:
   \`\`\`bash
   ~/uninstall-colibri.sh --dry-run
   \`\`\`
   **Result:** The script shows a list of items and their size. It does not change anything.
4. Run the script. Add \`--cline\` to remove Cline too:
   \`\`\`bash
   ~/uninstall-colibri.sh --cline
   \`\`\`
5. Type \`yes\` and push **Return**.

**Result:** The last line is \`colibri is removed.\` Run \`df -h ~\` again: approximately 20 GB more is free.

> **WARNING:** The script deletes the models. To use colibri again, you must download 19.4 GB again.

- If a line shows \`Failed (try again with sudo)\`, the item is in a system folder. Run the script again with \`sudo\`.
- colibri also writes chat logs with random names to \`$TMPDIR\`. The script cannot find them. macOS deletes them after some days.

\`\`\`bash
#!/usr/bin/env bash
# Removes colibri, its models, and its data from a Mac.
# Usage: ./uninstall-colibri.sh [--repo PATH] [--cline] [--brew] [--dry-run] [--yes]

REPO="$HOME/colibri"
REPO_SET=0
REMOVE_CLINE=0
REMOVE_BREW=0
DRY_RUN=0
ASSUME_YES=0

while [ $# -gt 0 ]; do
  case "$1" in
    --repo) REPO="$2"; REPO_SET=1; shift 2 ;;
    --cline) REMOVE_CLINE=1; shift ;;
    --brew) REMOVE_BREW=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --yes) ASSUME_YES=1; shift ;;
    -h|--help) sed -n '2,3p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

SETUP_HOME="\${COLI_SETUP_HOME:-$HOME/Library/Application Support/colibri}"
MODELS_ROOT="$HOME/colibri-models"
TMP="\${TMPDIR:-/tmp}"
TMP="\${TMP%/}"
TARGETS=()

add() { [ -e "$1" ] || [ -L "$1" ] && TARGETS+=("$1"); }

# Refuse paths that would delete the home folder or a system folder.
safe() {
  case "$1" in
    ""|"/"|"$HOME"|"$HOME/"|"/usr"|"/usr/local"|"/opt"|"/Users") return 1 ;;
  esac
  return 0
}

# 1. Find what to remove.
model_dir=""
if [ -f "$SETUP_HOME/setup.json" ] && command -v python3 >/dev/null; then
  model_dir=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("model_dir",""))' \\
    "$SETUP_HOME/setup.json" 2>/dev/null)
  model_dir="\${model_dir/#\\~/$HOME}"
  # The launcher is <colibri folder>/c/coli. Use it if --repo is not given.
  launcher=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("launcher",""))' \\
    "$SETUP_HOME/setup.json" 2>/dev/null)
  if [ "$REPO_SET" = 0 ] && [ -n "$launcher" ]; then
    REPO="\${launcher%/c/coli}"
  fi
fi

add "$REPO"
add "$MODELS_ROOT"
case "$model_dir" in
  ""|"$MODELS_ROOT"/*) ;;
  *) add "$model_dir" ;;
esac
add "$SETUP_HOME"
add "$HOME/.cache/colibri"
add "$TMP/colibri-tui-server.log"
for f in "$TMP"/coli-serve-*.pid "$TMP"/coli-serve-*.stop "$TMP"/coli-v4-prompt-* "$TMP"/coli-doc-*; do
  add "$f"
done
for f in /usr/local/bin/coli /usr/local/libexec/colibri "$HOME/.local/bin/coli" "$HOME/.local/libexec/colibri"; do
  add "$f"
done
if [ "$REMOVE_CLINE" = 1 ]; then
  add "$HOME/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev"
fi

# 2. Show the plan.
echo "colibri uninstall"
echo
if [ \${#TARGETS[@]} -eq 0 ]; then
  echo "No colibri files found."
else
  echo "These items will be deleted:"
  for t in "\${TARGETS[@]}"; do
    size=$(du -sh "$t" 2>/dev/null | cut -f1)
    printf '  %-6s %s\\n' "\${size:-?}" "$t"
  done
fi
[ "$REMOVE_CLINE" = 1 ] && echo "  VS Code extension: Cline (saoudrizwan.claude-dev)"
[ "$REMOVE_BREW" = 1 ] && echo "  Homebrew package: libomp (only if no other package needs it)"
echo
echo "Kept: Homebrew, git, Python, the Apple developer tools, and VS Code."
echo

if [ "$DRY_RUN" = 1 ]; then
  echo "Dry run: nothing was changed."
  exit 0
fi

if [ "$ASSUME_YES" != 1 ]; then
  printf 'Type yes to continue: '
  read -r answer
  [ "$answer" = "yes" ] || { echo "Stopped. Nothing was changed."; exit 1; }
fi

# 3. Stop the server.
if [ -x "$REPO/c/coli" ]; then
  (cd "$REPO" && c/coli stop >/dev/null 2>&1)
fi
for port in 8000 8790; do
  for pid in $(lsof -ti "tcp:$port" -sTCP:LISTEN 2>/dev/null); do
    if ps -p "$pid" -o command= | grep -qi 'coli'; then
      echo "Stopping colibri process $pid on port $port"
      kill "$pid" 2>/dev/null
    fi
  done
done
pkill -f 'colibri/c/coli' 2>/dev/null
sleep 1

# 4. Delete the files.
failed=0
for t in "\${TARGETS[@]}"; do
  if ! safe "$t"; then
    echo "Skipped (unsafe path): $t"
    failed=1
    continue
  fi
  if rm -rf "$t" 2>/dev/null; then
    echo "Deleted: $t"
  else
    echo "Failed (try again with sudo): $t"
    failed=1
  fi
done

# 5. Optional: the Cline extension.
if [ "$REMOVE_CLINE" = 1 ]; then
  if command -v code >/dev/null; then
    code --uninstall-extension saoudrizwan.claude-dev && echo "Removed: Cline extension"
  else
    echo "The code command is not on PATH. Remove Cline in VS Code > Extensions."
    failed=1
  fi
fi

# 6. Optional: libomp.
if [ "$REMOVE_BREW" = 1 ] && command -v brew >/dev/null; then
  if [ -n "$(brew uses --installed libomp)" ]; then
    echo "Kept libomp: other Homebrew packages need it."
  elif brew list libomp >/dev/null 2>&1; then
    brew uninstall libomp
  fi
fi

echo
if [ "$failed" = 1 ]; then
  echo "colibri uninstall finished with problems. Read the lines above."
  exit 1
fi
echo "colibri is removed."
\`\`\`

## Troubleshooting

| Problem | Fix |
| --- | --- |
| The download stopped | Run the command from [Install the model](#install-the-model) again. |
| \`needs N GB free for the download\` | Make more disk space free, then install the model again. |
| \`command not found\` for \`c/coli\` | You are not in the colibri folder. Go to it (for example \`cd ~/colibri\`), then try again. |
| The server test fails | Make sure that the server Terminal window is open. |
| Other problems | Show the install log with \`c/coli logs --install\`. Ask for help at <https://github.com/JustVugg/colibri/issues> and include the last lines of the log. |

## Related links

- [colibri on GitHub](https://github.com/JustVugg/colibri)
- [AI agent operational model](doc:ai-agent-operational-model)
- [llama.cpp portable runtime](doc:ai-agent-operational-model-llama-cpp)
`;export{e as default};