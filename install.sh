#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Vellum MD — Cross-Platform One-Command Local Installer & Runner
# Author: Harry Kurniawan (MIT License)
#
# Supports: macOS, Linux, and Windows (Git Bash / MSYS2)
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/mzhar91/vellumd/main/install.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/mzhar91/vellumd/main/install.sh | bash -s -- --local-repo "$PWD"
# ==============================================================================

ORIG_PWD="$(pwd)"
DEFAULT_REPO_URL="https://github.com/mzhar91/vellumd.git"
REPO_URL="${VELLUM_REPO_URL:-$DEFAULT_REPO_URL}"
BRANCH="${VELLUM_BRANCH:-main}"
INSTALL_DIR="${VELLUM_DIR:-$HOME/.vellum-md}"
LOCAL_REPO_PATH_ARG="${VELLUM_LOCAL_REPO:-}"
CREATE_SHORTCUT=1
AUTO_RUN=1
APP_URL="http://127.0.0.1:1710"

# Styled terminal output (safe fallback when not a TTY)
if [[ -t 1 ]]; then
  GOLD=$'\033[38;5;179m'
  GREEN=$'\033[38;5;114m'
  RED=$'\033[38;5;203m'
  DIM=$'\033[2m'
  BOLD=$'\033[1m'
  RESET=$'\033[0m'
else
  GOLD="" GREEN="" RED="" DIM="" BOLD="" RESET=""
fi

info()  { printf "%s[Vellum MD]%s %s\n" "$GOLD$BOLD" "$RESET" "$1"; }
ok()    { printf "%s[✓]%s %s\n" "$GREEN$BOLD" "$RESET" "$1"; }
error() { printf "%s[✗]%s %s\n" "$RED$BOLD" "$RESET" "$1" >&2; }

usage() {
  cat <<EOF
Vellum MD — Local Installer, Desktop Shortcut Setup & Runner
Created by Harry Kurniawan

Options:
  --repo <url>          Public Git repository URL (or set VELLUM_REPO_URL)
  --branch <name>       Git branch to clone (default: main)
  --dir <path>          Install directory (default: ~/.vellum-md)
  --local-repo <path>   Local folder for read-only Local Repo Sync
  --no-shortcut         Skip creating the Desktop shortcut
  --no-run              Install/update only, do not start the app
  -h, --help            Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --repo)
      REPO_URL="${2:-}"
      shift 2
      ;;
    --branch)
      BRANCH="${2:-}"
      shift 2
      ;;
    --dir)
      INSTALL_DIR="${2:-}"
      shift 2
      ;;
    --local-repo)
      LOCAL_REPO_PATH_ARG="${2:-}"
      shift 2
      ;;
    --no-shortcut)
      CREATE_SHORTCUT=0
      shift
      ;;
    --no-run)
      AUTO_RUN=0
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      error "Unknown argument: $1"
      usage
      exit 1
      ;;
  esac
done

detect_os() {
  local uname_out
  uname_out="$(uname -s 2>/dev/null || echo Unknown)"
  case "$uname_out" in
    Darwin*)               echo "macos" ;;
    Linux*)                echo "linux" ;;
    MINGW*|MSYS*|CYGWIN*)  echo "windows" ;;
    *)                     echo "unknown" ;;
  esac
}

# Resolve a possibly relative path against the caller's original working directory
resolve_path_from_orig() {
  local raw="$1"
  if [[ "$raw" == "~" ]]; then
    printf "%s" "$HOME"
  elif [[ "$raw" == "~/"* ]]; then
    printf "%s/%s" "$HOME" "${raw#~/}"
  elif [[ "$raw" == /* ]] || [[ "$raw" =~ ^[A-Za-z]:[\\/] ]]; then
    printf "%s" "$raw"
  else
    printf "%s/%s" "$ORIG_PWD" "$raw"
  fi
}

INSTALL_DIR="$(resolve_path_from_orig "$INSTALL_DIR")"
RESOLVED_LOCAL_REPO=""
if [[ -n "$LOCAL_REPO_PATH_ARG" ]]; then
  RAW_LOCAL="$(resolve_path_from_orig "$LOCAL_REPO_PATH_ARG")"
  RESOLVED_LOCAL_REPO="$(cd "$RAW_LOCAL" 2>/dev/null && pwd || printf "%s" "$RAW_LOCAL")"
fi

OS_TYPE="$(detect_os)"
info "Detected OS: $OS_TYPE"

# Validate repository URL before cloning
if [[ -z "$REPO_URL" || "$REPO_URL" == *"YOUR_USERNAME"* ]]; then
  error "Invalid repository URL ($REPO_URL)."
  printf "  Pass a Git repo URL via %s--repo <url>%s or %sVELLUM_REPO_URL=<url>%s.\n" "$BOLD" "$RESET" "$BOLD" "$RESET" >&2
  exit 1
fi

# Check Git
if ! command -v git >/dev/null 2>&1; then
  error "Git is required but not installed. Please install Git first."
  exit 1
fi

# Locate Node.js >= 22 (checks PATH, Homebrew, Volta, fnm, and nvm safely under set -u)
ensure_node_22() {
  for p in "/opt/homebrew/bin" "/usr/local/bin" "$HOME/.volta/bin" "$HOME/.fnm/current/bin"; do
    if [[ -d "$p" && ":$PATH:" != *":$p:"* ]]; then
      export PATH="$p:$PATH"
    fi
  done

  local major=0
  if command -v node >/dev/null 2>&1; then
    major="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
  fi

  if [[ "$major" -lt 22 ]]; then
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    if [[ -d "$NVM_DIR/versions/node" ]]; then
      local best_bin=""
      local best_ver=0
      for dir in "$NVM_DIR/versions/node"/v*; do
        [[ -x "$dir/bin/node" ]] || continue
        local vname="${dir##*/v}"
        local vmaj="${vname%%.*}"
        if [[ "$vmaj" =~ ^[0-9]+$ && "$vmaj" -ge 22 && "$vmaj" -ge "$best_ver" ]]; then
          best_ver="$vmaj"
          best_bin="$dir/bin"
        fi
      done
      if [[ -n "$best_bin" ]]; then
        export PATH="$best_bin:$PATH"
      fi
    elif [[ -s "$NVM_DIR/nvm.sh" ]]; then
      set +u
      # shellcheck disable=SC1091
      source "$NVM_DIR/nvm.sh" >/dev/null 2>&1 || true
      set -u
    fi
  fi
}

ensure_node_22

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  error "Node.js (>= 22) and npm are required. Install from https://nodejs.org or via nvm."
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [[ "$NODE_MAJOR" -lt 22 ]]; then
  error "Node.js v22+ is required (detected: $(node -v)). Please upgrade Node.js."
  exit 1
fi

NODE_BIN_DIR="$(dirname "$(command -v node)")"
ok "Prerequisites ready (Node $(node -v), npm $(npm -v), git)"

# Ensure parent directory exists and clone or update repository
mkdir -p "$(dirname "$INSTALL_DIR")"

if [[ -d "$INSTALL_DIR/.git" ]]; then
  info "Updating existing Vellum MD installation in $INSTALL_DIR..."
  git -C "$INSTALL_DIR" fetch --depth 1 origin "$BRANCH"
  git -C "$INSTALL_DIR" checkout "$BRANCH" >/dev/null 2>&1 || git -C "$INSTALL_DIR" checkout -b "$BRANCH" "origin/$BRANCH"
  git -C "$INSTALL_DIR" pull --ff-only origin "$BRANCH"
  ok "Repository updated."
elif [[ -e "$INSTALL_DIR" ]]; then
  error "Directory $INSTALL_DIR already exists and is not a Git repository."
  printf "  Remove it or specify another path with %s--dir <path>%s.\n" "$BOLD" "$RESET" >&2
  exit 1
else
  info "Creating folder and cloning Vellum MD into $INSTALL_DIR..."
  git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$INSTALL_DIR"
  ok "Cloned into $INSTALL_DIR."
fi

cd "$INSTALL_DIR"
INSTALL_DIR="$(pwd)"

# Install npm dependencies
info "Installing dependencies..."
if [[ -f "package-lock.json" ]]; then
  npm ci --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi
ok "Dependencies installed."

# Initialize .env if needed
if [[ ! -f ".env" && -f ".env.example" ]]; then
  cp .env.example .env
fi

# Safely update LOCAL_REPO_PATH in .env using Node (no sed escaping bugs)
if [[ -n "$RESOLVED_LOCAL_REPO" ]]; then
  VELLUM_SET_LOCAL="$RESOLVED_LOCAL_REPO" node -e '
    const fs = require("node:fs");
    const val = process.env.VELLUM_SET_LOCAL;
    let content = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
    if (/^#?\s*LOCAL_REPO_PATH=/m.test(content)) {
      content = content.replace(/^#?\s*LOCAL_REPO_PATH=.*$/m, `LOCAL_REPO_PATH=${val}`);
    } else {
      content = content.replace(/\s*$/, "") + `\nLOCAL_REPO_PATH=${val}\n`;
    }
    fs.writeFileSync(".env", content, "utf8");
  '
  ok "Configured read-only Local Repo Sync path: $RESOLVED_LOCAL_REPO"
fi

# Generate reusable local launcher script inside $INSTALL_DIR
LAUNCHER_SH="$INSTALL_DIR/launch-vellum-md.sh"
cat > "$LAUNCHER_SH" <<EOF
#!/usr/bin/env bash
set -euo pipefail

# Ensure Node.js 22+ is available even when launched from GUI Desktop shortcut
for p in "$NODE_BIN_DIR" "/opt/homebrew/bin" "/usr/local/bin" "\$HOME/.volta/bin"; do
  if [[ -d "\$p" && ":\$PATH:" != *":\$p:"* ]]; then
    export PATH="\$p:\$PATH"
  fi
done

if ! command -v node >/dev/null 2>&1; then
  export NVM_DIR="\${NVM_DIR:-\$HOME/.nvm}"
  if [[ -d "\$NVM_DIR/versions/node" ]]; then
    for dir in "\$NVM_DIR/versions/node"/v*; do
      [[ -x "\$dir/bin/node" ]] || continue
      vname="\${dir##*/v}"
      vmaj="\${vname%%.*}"
      if [[ "\$vmaj" =~ ^[0-9]+$ && "\$vmaj" -ge 22 ]]; then
        export PATH="\$dir/bin:\$PATH"
      fi
    done
  fi
fi

open_browser() {
  case "\$(uname -s)" in
    Darwin*) open "$APP_URL" >/dev/null 2>&1 || true ;;
    Linux*)  xdg-open "$APP_URL" >/dev/null 2>&1 || true ;;
    MINGW*|MSYS*|CYGWIN*) cmd.exe /c start "" "$APP_URL" >/dev/null 2>&1 || true ;;
  esac
}

is_server_up() {
  node -e 'fetch("$APP_URL").then(() => process.exit(0)).catch(() => process.exit(1))' >/dev/null 2>&1
}

cd "$INSTALL_DIR"

# If already running, just open the browser instead of failing on port 1710
if is_server_up; then
  echo "Vellum MD is already running at $APP_URL — opening browser..."
  open_browser
  exit 0
fi

# Wait until Vite dev server responds, then open browser
(
  for _ in \$(seq 1 40); do
    if is_server_up; then
      open_browser
      exit 0
    fi
    sleep 0.35
  done
) &

echo "=========================================="
echo "  Vellum MD — Parchment Markdown Workspace"
echo "  URL: $APP_URL"
echo "  Press Ctrl+C to stop."
echo "=========================================="
echo ""
exec npm run dev
EOF
chmod +x "$LAUNCHER_SH"

# Create OS-specific Desktop shortcut
create_desktop_shortcut() {
  case "$OS_TYPE" in
    macos)
      local desktop_dir="$HOME/Desktop"
      mkdir -p "$desktop_dir"
      local shortcut="$desktop_dir/Vellum MD.command"
      cat > "$shortcut" <<EOF
#!/usr/bin/env bash
exec "$LAUNCHER_SH"
EOF
      chmod +x "$shortcut"
      ok "Created macOS Desktop shortcut: $shortcut"
      ;;

    linux)
      local desktop_dir=""
      if command -v xdg-user-dir >/dev/null 2>&1; then
        desktop_dir="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
      fi
      desktop_dir="${desktop_dir:-${XDG_DESKTOP_DIR:-$HOME/Desktop}}"
      local apps_dir="$HOME/.local/share/applications"
      local icon_path="$INSTALL_DIR/client/public/favicon.ico"
      mkdir -p "$desktop_dir" "$apps_dir"

      local desktop_entry="[Desktop Entry]
Version=1.0
Type=Application
Name=Vellum MD
Comment=Parchment Markdown Viewer & Editor by Harry Kurniawan
Exec=\"$LAUNCHER_SH\"
Icon=$icon_path
Terminal=true
Categories=Office;Utility;TextEditor;
StartupNotify=true
"
      printf "%s" "$desktop_entry" > "$desktop_dir/Vellum MD.desktop"
      chmod +x "$desktop_dir/Vellum MD.desktop"

      printf "%s" "$desktop_entry" > "$apps_dir/vellum-md.desktop"
      chmod +x "$apps_dir/vellum-md.desktop"

      if command -v gio >/dev/null 2>&1; then
        gio set "$desktop_dir/Vellum MD.desktop" metadata::trusted true 2>/dev/null || true
      fi
      ok "Created Linux Desktop shortcut: $desktop_dir/Vellum MD.desktop"
      ;;

    windows)
      local launcher_cmd="$INSTALL_DIR/launch-vellum-md.cmd"
      local win_install_dir
      win_install_dir="$(cygpath -w "$INSTALL_DIR" 2>/dev/null || printf "%s" "$INSTALL_DIR")"
      cat > "$launcher_cmd" <<EOF
@echo off
chcp 65001 >nul
title Vellum MD
cd /d "$win_install_dir"
node -e "fetch('$APP_URL').then(()=>process.exit(0)).catch(()=>process.exit(1))" >nul 2>&1
if %ERRORLEVEL%==0 (
  echo Vellum MD is already running at $APP_URL - opening browser...
  start "" "$APP_URL"
  exit /b 0
)
start "" /b cmd /c "timeout /t 2 /nobreak >nul && start \"\" \"$APP_URL\""
echo ==========================================
echo   Vellum MD - Parchment Markdown Workspace
echo   URL: $APP_URL
echo   Press Ctrl+C to stop.
echo ==========================================
npm run dev
EOF
      if command -v powershell.exe >/dev/null 2>&1; then
        local ps_dir="${win_install_dir//\'/\'\'}"
        powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "\
          \$ws = New-Object -ComObject WScript.Shell; \
          \$desktop = [Environment]::GetFolderPath('Desktop'); \
          \$sc = \$ws.CreateShortcut((Join-Path \$desktop 'Vellum MD.lnk')); \
          \$sc.TargetPath = '$ps_dir\\launch-vellum-md.cmd'; \
          \$sc.WorkingDirectory = '$ps_dir'; \
          \$sc.IconLocation = '$ps_dir\\client\\public\\favicon.ico'; \
          \$sc.Description = 'Vellum MD - Parchment Markdown Workspace by Harry Kurniawan'; \
          \$sc.Save()" >/dev/null 2>&1 && ok "Created Windows Desktop shortcut: Desktop\\Vellum MD.lnk" || true
      fi
      ;;

    *)
      info "Desktop shortcut skipped for unrecognized OS ($OS_TYPE). Run via: $LAUNCHER_SH"
      ;;
  esac
}

if [[ "$CREATE_SHORTCUT" -eq 1 ]]; then
  create_desktop_shortcut
fi

if [[ "$AUTO_RUN" -eq 0 ]]; then
  ok "Installation complete! Launch anytime from your Desktop shortcut or via:"
  printf "  %s%s%s\n" "$DIM" "$LAUNCHER_SH" "$RESET"
  exit 0
fi

printf "\n"
info "Launching Vellum MD at ${BOLD}${APP_URL}${RESET}..."
exec "$LAUNCHER_SH"
