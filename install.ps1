# ==============================================================================
# Vellum MD — Windows One-Command Local Installer & Runner (PowerShell)
# Author: Harry Kurniawan (MIT License)
#
# Usage:
#   irm https://raw.githubusercontent.com/mzhar91/vellumd/main/install.ps1 | iex
#
# With options (run locally or via downloaded script):
#   .\install.ps1 -LocalRepo "$PWD"
#   .\install.ps1 -RepoUrl "https://github.com/mzhar91/vellumd.git" -NoRun
# ==============================================================================

param(
  [string]$RepoUrl = $(if ($env:VELLUM_REPO_URL) { $env:VELLUM_REPO_URL } else { "https://github.com/mzhar91/vellumd.git" }),
  [string]$Branch = $(if ($env:VELLUM_BRANCH) { $env:VELLUM_BRANCH } else { "main" }),
  [string]$InstallDir = $(if ($env:VELLUM_DIR) { $env:VELLUM_DIR } else { Join-Path $HOME ".vellum-md" }),
  [string]$LocalRepo = $(if ($env:VELLUM_LOCAL_REPO) { $env:VELLUM_LOCAL_REPO } else { "" }),
  [switch]$NoShortcut,
  [switch]$NoRun
)

$ErrorActionPreference = "Stop"
$AppUrl = "http://127.0.0.1:5173"

function Write-Info([string]$msg) { Write-Host "[Vellum MD] $msg" -ForegroundColor Yellow }
function Write-Ok([string]$msg)   { Write-Host "[OK] $msg" -ForegroundColor Green }
function Write-Err([string]$msg)  { Write-Host "[ERROR] $msg" -ForegroundColor Red }

function Invoke-Checked([string]$label, [scriptblock]$cmd) {
  & $cmd
  if ($LASTEXITCODE -ne 0) {
    throw "$label failed with exit code $LASTEXITCODE."
  }
}

if (-not $RepoUrl -or $RepoUrl -like "*YOUR_USERNAME*") {
  Write-Err "Invalid repository URL ($RepoUrl)."
  exit 1
}

# Resolve -LocalRepo against caller's original working directory BEFORE changing folders
$resolvedLocalRepo = ""
if ($LocalRepo) {
  if (Test-Path $LocalRepo) {
    $resolvedLocalRepo = (Resolve-Path $LocalRepo).Path
  } else {
    $resolvedLocalRepo = $LocalRepo
  }
}

# Check Git
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Err "Git is required but not installed. Download from https://git-scm.com/download/win"
  exit 1
}

# Check Node.js >= 22 & npm
if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Write-Err "Node.js (>= 22) and npm are required. Download from https://nodejs.org"
  exit 1
}

$nodeVersion = (node -v).Trim()
$nodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 22) {
  Write-Err "Node.js v22+ is required (detected: $nodeVersion). Please upgrade Node.js."
  exit 1
}

Write-Ok "Prerequisites ready (Node $nodeVersion, git)"

# Ensure parent folder exists & clone or update repository
$parentDir = Split-Path -Parent $InstallDir
if ($parentDir -and -not (Test-Path $parentDir)) {
  New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
}

if (Test-Path (Join-Path $InstallDir ".git")) {
  Write-Info "Updating existing Vellum MD installation in $InstallDir..."
  Invoke-Checked "git fetch" { git -C $InstallDir fetch --depth 1 origin $Branch }
  git -C $InstallDir checkout $Branch 2>$null
  if ($LASTEXITCODE -ne 0) {
    Invoke-Checked "git checkout" { git -C $InstallDir checkout -b $Branch "origin/$Branch" }
  }
  Invoke-Checked "git pull" { git -C $InstallDir pull --ff-only origin $Branch }
  Write-Ok "Repository updated."
} elseif (Test-Path $InstallDir) {
  Write-Err "Directory $InstallDir already exists and is not a Git repository. Remove it or pass -InstallDir."
  exit 1
} else {
  Write-Info "Creating folder and cloning Vellum MD into $InstallDir..."
  Invoke-Checked "git clone" { git clone --depth 1 --branch $Branch $RepoUrl $InstallDir }
  Write-Ok "Cloned into $InstallDir."
}

$InstallDir = (Resolve-Path $InstallDir).Path
Set-Location $InstallDir

# Install npm dependencies
Write-Info "Installing dependencies..."
if (Test-Path "package-lock.json") {
  Invoke-Checked "npm ci" { npm ci --no-audit --no-fund }
} else {
  Invoke-Checked "npm install" { npm install --no-audit --no-fund }
}
Write-Ok "Dependencies installed."

# Initialize .env if needed
if (-not (Test-Path ".env") -and (Test-Path ".env.example")) {
  Copy-Item ".env.example" ".env"
}

if ($resolvedLocalRepo) {
  $env:VELLUM_SET_LOCAL = $resolvedLocalRepo
  Invoke-Checked "update .env" {
    node -e 'const fs=require("node:fs");const v=process.env.VELLUM_SET_LOCAL;let c=fs.existsSync(".env")?fs.readFileSync(".env","utf8"):"";c=/^#?\s*LOCAL_REPO_PATH=/m.test(c)?c.replace(/^#?\s*LOCAL_REPO_PATH=.*$/m,"LOCAL_REPO_PATH="+v):c.replace(/\s*$/,"")+"\nLOCAL_REPO_PATH="+v+"\n";fs.writeFileSync(".env",c,"utf8");'
  }
  Remove-Item Env:\VELLUM_SET_LOCAL -ErrorAction SilentlyContinue
  Write-Ok "Configured read-only Local Repo Sync path: $resolvedLocalRepo"
}

# Create Windows launcher batch script (UTF-8 without BOM + already-running guard)
$launcherCmd = Join-Path $InstallDir "launch-vellum-md.cmd"
$launcherBody = @"
@echo off
chcp 65001 >nul
title Vellum MD
cd /d "$InstallDir"
node -e "fetch('$AppUrl').then(()=>process.exit(0)).catch(()=>process.exit(1))" >nul 2>&1
if %ERRORLEVEL%==0 (
  echo Vellum MD is already running at $AppUrl - opening browser...
  start "" "$AppUrl"
  exit /b 0
)
start "" /b cmd /c "timeout /t 2 /nobreak >nul && start \"\" \"$AppUrl\""
echo ==========================================
echo   Vellum MD - Parchment Markdown Workspace
echo   URL: $AppUrl
echo   Press Ctrl+C to stop.
echo ==========================================
echo.
npm run dev
"@
[System.IO.File]::WriteAllText($launcherCmd, $launcherBody, (New-Object System.Text.UTF8Encoding $false))

# Create Windows Desktop Shortcut (.lnk)
if (-not $NoShortcut) {
  try {
    $desktopPath = [Environment]::GetFolderPath("Desktop")
    if (-not (Test-Path $desktopPath)) {
      New-Item -ItemType Directory -Path $desktopPath -Force | Out-Null
    }
    $shortcutPath = Join-Path $desktopPath "Vellum MD.lnk"
    $iconPath = Join-Path $InstallDir "client\public\favicon.ico"

    $ws = New-Object -ComObject WScript.Shell
    $sc = $ws.CreateShortcut($shortcutPath)
    $sc.TargetPath = $launcherCmd
    $sc.WorkingDirectory = $InstallDir
    if (Test-Path $iconPath) {
      $sc.IconLocation = $iconPath
    }
    $sc.Description = "Vellum MD - Parchment Markdown Workspace by Harry Kurniawan"
    $sc.Save()
    Write-Ok "Created Windows Desktop shortcut: $shortcutPath"
  } catch {
    Write-Info "Could not create Desktop shortcut automatically: $($_.Exception.Message)"
  }
}

if ($NoRun) {
  Write-Ok "Installation complete! Launch anytime from the 'Vellum MD' Desktop shortcut."
  exit 0
}

Write-Host ""
Write-Info "Launching Vellum MD at $AppUrl..."
& $launcherCmd
