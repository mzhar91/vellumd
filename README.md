# Vellum MD

A calm, **100% client-side** Markdown viewer and editor built with **Vue 3 + Vite 8**, crafted in an **Authentic Historical Vellum** palette (warm calfskin parchment, iron-gall ink, illuminated gold leaf, and rubric crimson accents).

Created by **Harry Kurniawan** · Licensed under the [MIT License](./LICENSE).

---

## Features

- **100% Client-Side Storage (IndexedDB)**: Create, edit, organize folders, rename, delete, upload, and full-text search `.md` / `.markdown` notes offline directly in the browser — zero backend server required.
- **VS Code-Style Multi-File Tabs**: Open multiple documents side by side in tabs with per-tab draft preservation, unsaved indicators, middle-click close, and session restoration.
- **Obsidian-Flavored Markdown + GFM**: Supports YAML Frontmatter Properties, Callouts (`[!NOTE]`, `[!WARNING]`, foldable `+/-`), nested & extended checklists (`[ ]`, `[x]`, `[-]`, `[/]`, `[>]`, `[!]`), `==highlights==`, `[[wikilinks]]`, `#tags`, and `%% hidden comments %%`.
- **Interactive Mermaid Diagrams**: Lazy-loaded Mermaid rendering in illuminated parchment theme with inline zoom (`−` / `100%` / `+` / `Fit` / `Ctrl+Scroll`), click-and-drag panning, and a fullscreen zoom & pan lightbox (`20%`–`600%`).
- **Local Repo Sync (Read-Only, Localhost Only)**: When running locally (`localhost` / `127.0.0.1`), pull `.md` files read-only from any local Git repository folder (File System Access API `mode: 'read'` or Vite dev bridge) with optional auto-refresh on tab focus. Automatically hidden on online deployments.
- **Optional Google Drive Sync (`drive.file` scope)**: Two-way sync to each user's own Google Drive (`Vellum Workspace` folder) with zero server storage and free-tier Google OAuth Client ID.
- **In-UI App & Source Updater**: Click the update icon in the top bar (or notice its indicator dot when updates are available) to check for incoming Git commits, run a safe fast-forward `git pull` + automatic `npm ci` when dependencies change (in local mode), or reload into a newly deployed static CDN build (in online mode).
- **Read · Split · Write & Export**: Resizable split editor (`Write | Split | Read`), collapsible Workspace rail (`⌘\`), live Table of Contents, instant search (`⌘K`), raw `.md` download, standalone HTML export, and crisp white-paper Print/PDF layout.

---

## One-Command Local Install & Desktop Shortcut (No Manual `git clone`)

Menjalankan 1 perintah di bawah ini akan otomatis:
1. Membuat folder instalasi (`~/.vellum-md` di macOS/Linux, `%USERPROFILE%\.vellum-md` di Windows),
2. Clone (atau update `git pull` jika sudah terpasang) repo public ini & install dependencies,
3. Membuat **Desktop shortcut otomatis** sesuai OS:
   - **macOS**: `~/Desktop/Vellum MD.command`
   - **Linux**: `~/Desktop/Vellum MD.desktop` (+ menu aplikasi `~/.local/share/applications/vellum-md.desktop`)
   - **Windows**: `Desktop\Vellum MD.lnk` (dengan ikon Vellum MD)
4. Langsung menjalankan **Vellum MD** di `http://127.0.0.1:1710` dan membuka browser.

### macOS & Linux

```bash
curl -fsSL https://raw.githubusercontent.com/mzhar91/vellumd/main/install.sh | bash
```

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/mzhar91/vellumd/main/install.ps1 | iex
```

### Opsi Tambahan Installer

```bash
# macOS / Linux: install sekaligus arahkan Local Repo Sync (read-only) ke folder saat ini
curl -fsSL https://raw.githubusercontent.com/mzhar91/vellumd/main/install.sh | bash -s -- \
  --local-repo "$PWD"

# macOS / Linux: install saja tanpa langsung menjalankan server
curl -fsSL https://raw.githubusercontent.com/mzhar91/vellumd/main/install.sh | bash -s -- --no-run
```

```powershell
# Windows PowerShell: install sekaligus arahkan Local Repo Sync ke folder saat ini
$env:VELLUM_LOCAL_REPO = "$PWD"
irm https://raw.githubusercontent.com/mzhar91/vellumd/main/install.ps1 | iex
```

Setelah terpasang, kamu cukup **double-click shortcut `Vellum MD` di Desktop** kapan saja untuk menjalankan aplikasi!

---

## Free Google Drive Sync Setup (No Billing / Credit Card Needed)

1. Open [Google Cloud Console](https://console.cloud.google.com/) with any free Google account and create a project.
2. Go to **APIs & Services → Library** and enable **Google Drive API**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External**.
   - Add scope `https://www.googleapis.com/auth/drive.file` (restricted only to files Vellum MD creates — no paid CASA audit required).
   - Under **Test users**, add your Gmail address (free Testing mode supports up to 100 test users without review).
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Add your dev/prod URLs under **Authorized JavaScript origins** (e.g. `http://127.0.0.1:1710`, `https://your-site.pages.dev`).
5. Copy the generated Client ID into `.env`:

```env
VITE_GOOGLE_CLIENT_ID=1234567890-xxxx.apps.googleusercontent.com
```

*(You can also leave `.env` empty and paste the Client ID directly inside the **Drive** modal in the app.)*

---

## Manual Development & Static Deployment

```bash
# Install dependencies (requires Node.js >= 22)
npm install

# Run pure-static Vite dev server (http://127.0.0.1:1710)
npm run dev

# Build static production bundle into dist/
npm run build

# Preview built static site locally (http://127.0.0.1:1710)
npm run preview

# Run automated tests
npm test
```

### Deploy Online (Free Static Hosting)
- **Cloudflare Pages / Netlify**: Build command `npm run build`, output directory `dist` (security headers automatically applied via `client/public/_headers`).
- **Vercel**: Import repo directly (`vercel.json` is preconfigured with build, SPA rewrite, and CSP headers).
- Set `VITE_GOOGLE_CLIENT_ID` as a build environment variable if you want Google Drive Sync pre-configured for all visitors.

---

## Author & License

- **Creator / Author**: **Harry Kurniawan**
- **License**: Released under the [MIT License](./LICENSE) — free to use, modify, and distribute with attribution.
