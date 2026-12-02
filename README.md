# Newsletter Submission Portal

Contributors submit a story and photos without logging in. The form checks everything as they type: photo size, blur, captions, credits, misspelt names and missing details. Submit stays blocked until every issue is fixed. Accepted submissions go to Google Drive, and each one gets a row in a Google Sheet. Your team reviews submissions on a dashboard behind Google sign-in, and the client team gets a simpler read-only view.

- **Frontend:** React 18 + Vite (`client/`)
- **Backend:** Node.js 18+ / Express (`server/`)
- **Storage:** Google Drive + Google Sheets (or a local folder for development)
- **Auth:** Sign in with Google, with access controlled by email or domain allowlists
- **Optional:** AI article drafts (Claude API), saved as Google Docs

### Design
A "contact sheet" design system: each uploaded photo is a proof frame stamped *Sharp* or *Blurry*.
Cobalt `#2446E8` for actions, marigold `#FFB627` for "picked for the issue", proof red `#D93A3F` for problems,
on cool paper `#F4F6FB`. Typeface: Schibsted Grotesk (Google Fonts). All tokens are CSS variables at the top of
`client/src/styles.css`, so a brand change is a few lines.

- Contributor form: step rail with live checklist, contact-sheet photo grid, sticky "Send story" bar
- Admin portal: dark sidebar, metrics strip, submission list with photo thumbnails, review drawer with activity timeline
- Client view: magazine-style line-up with a lead story

---

## 1. Run it locally (5 minutes, no Google setup needed)

```bash
npm run install:all
cp server/.env.example server/.env      # defaults: local storage + DEV_LOGIN=true
npm run dev:server                       # API on http://localhost:4000
npm run dev:client                       # app on http://localhost:5173 (second terminal)
```

- Open http://localhost:5173 and submit a story.
- Admin portal: go to `/login` ("Admin sign-in" at top right), type `editor@yourcompany.com` (or whatever you put in `TEAM_EMAILS`) under "development only" to reach the team dashboard.
- Add an email to `CLIENT_EMAILS` and sign in with it to see the client view.
- Local data is saved to `server/data/`. Edit `server/data/names.json` to change the list of known names.

## 2. What the checks do

| Check | Rule (configurable in `.env`) |
|---|---|
| Photo size | **Any size accepted** by default. To enforce print quality, set `MIN_LONG_EDGE_PX` (e.g. 1600) and `MIN_FILE_KB` (e.g. 200, catches WhatsApp or screenshot copies). |
| Upload limit | `MAX_FILE_MB` (100) per photo, to protect the server |
| Blur | Laplacian-variance sharpness score < `BLUR_THRESHOLD` (60) gets flagged |
| Captions | Required for every photo, ≥ `MIN_CAPTION_CHARS` (15) |
| Photographer credit | Required for every photo |
| Names | Credits and people-in-photo are checked against the known names list. Near-misses ("Priya Ramen") get a one-click fix ("Priya Raman") or an "It's correct" button. Captions and the story body are also scanned for misspelt known names. Bad capitalisation and first-name-only entries are flagged. |
| Details | Name, email, headline, section, event date and location are required. Story must be `MIN_STORY_WORDS`–`MAX_STORY_WORDS` words. |

The browser and the server run the same checks, so nobody can bypass them by skipping the form.

**Tune the blur threshold with real photos.** Ask for 20–30 past submissions (good and bad), upload them, and read the "sharpness" number shown under each photo. Set `BLUR_THRESHOLD` just above the scores of the photos you'd reject. If photos with deliberately soft backgrounds get flagged, set `ALLOW_BLUR_OVERRIDE=true` so contributors can tick "the soft focus is intentional".

## 3. Google setup (for production)

### a) Google Cloud project
1. Create a project at https://console.cloud.google.com.
2. Enable the **Google Drive API** and **Google Sheets API**.

### b) Service account (writes to Drive and Sheets)
1. IAM & Admin → Service Accounts → Create. Then Keys → Add key → JSON. Save the file as `server/service-account.json`.
2. **Use a Shared Drive.** Service accounts have no storage quota of their own, so uploads to a normal "My Drive" folder fail. Create a Shared Drive (needs Google Workspace), add the service account's email as **Content manager**, and create a folder inside it for submissions. Copy that folder's ID from its URL into `GOOGLE_DRIVE_ROOT_FOLDER_ID`.
3. Create a Google Sheet, share it with the service account email as **Editor**, and put its ID into `GOOGLE_SHEET_ID`. The `Submissions` and `Names` tabs are created automatically on first use.
4. Set `STORAGE_MODE=google`.

**The Sheet:** one row per submission. Status, Selected and Reviewer Notes can also be edited directly in the Sheet, and the dashboard picks those changes up. Don't edit the last column (Record JSON). Put known names one per row in the `Names` tab, column A.

### c) Google sign-in
1. APIs & Services → OAuth consent screen. Choose **Internal** if everyone signing in is on your Workspace domain, which needs no Google verification. Otherwise choose External; basic sign-in scopes (email/profile) don't need verification either.
2. Credentials → Create credentials → OAuth client ID → **Web application**. Under Authorised JavaScript origins, add your site URL (and `http://localhost:5173` for development).
3. Put the client ID into `GOOGLE_CLIENT_ID`.
4. Set who can sign in: `TEAM_EMAILS` / `TEAM_DOMAINS` and `CLIENT_EMAILS` / `CLIENT_DOMAINS`, comma separated.
5. Set `DEV_LOGIN=false`. It is ignored automatically when `NODE_ENV=production`.

### d) Optional AI drafting
Set `ANTHROPIC_API_KEY`. A **Generate draft** button then appears in each submission's review panel. It writes a 250–450 word article that keeps every fact and name exactly as submitted, and saves it as a Google Doc (in `GOOGLE_DRIVE_DRAFTS_FOLDER_ID` if set, otherwise in the submission's folder).

## 4. Deploy

It deploys as one Node app: the server serves the built React app.

```bash
npm run install:all
npm run build                 # builds client/dist
NODE_ENV=production npm start
```

This works on Render, Railway, Fly.io, a VPS, or Google Cloud Run. Set the environment variables from `server/.env.example`. For hosts where you can't upload a key file, paste the service account JSON into `GOOGLE_SERVICE_ACCOUNT_JSON`. Always set a long random `JWT_SECRET`; the server refuses to start in production without one.

Behind a proxy or load balancer, make sure HTTPS is on. Session cookies are `Secure` in production.

## 5. Project structure

```
server/
  src/index.js                 Express app, security headers, rate limit, serves client/dist
  src/config.js                All settings and quality rules (from .env)
  src/routes/submissions.js    Public submit + config; team/client list, detail, photos, review, draft
  src/routes/auth.js           Google sign-in, dev sign-in, session
  src/routes/admin.js          Admin settings: known names list (GET/PUT), rules, access
  src/middleware/auth.js       Allowlist roles, JWT session cookie
  src/services/validation.js   Server-side checks incl. blur scoring (sharp)
  src/services/googleStore.js  Drive + Sheets storage
  src/services/localStore.js   Local folder storage for development
  src/services/drafting.js     Claude API article drafting
client/
  src/pages/SubmitPage.jsx     Contributor form with live checklist and one-click fixes
  src/lib/checks.js            Browser-side checks (blur, size, names, fields)
  src/pages/TeamDashboard.jsx  Filters, table, review drawer (status, select, notes, draft, history)
  src/pages/AdminSettings.jsx  Admin: manage known names, view quality rules and access list
  src/pages/ClientView.jsx     Read-only view of selected / approved stories
  src/pages/LoginPage.jsx      Sign in with Google
```

## 6. API summary

| Method | Path | Who |
|---|---|---|
| GET | `/api/config` | public (rules, known names, sign-in config) |
| POST | `/api/submissions` | public (multipart: fields + `photos[]` + `photoMeta` JSON) |
| GET | `/api/submissions` | team (all), client (selected/approved only, no contact details or notes) |
| GET | `/api/submissions/:id` | team, client |
| GET | `/api/submissions/:id/photos/:photoId` | team, client (proxied from Drive) |
| PATCH | `/api/submissions/:id` | team (`status`, `selected`, `notes`) |
| POST | `/api/submissions/:id/draft` | team (needs `ANTHROPIC_API_KEY`) |
| GET | `/api/admin/settings` | team (names, rules, access list) |
| PUT | `/api/admin/names` | team (`{ names: [...] }`, saved to the Sheet's Names tab) |
| POST | `/api/auth/google` · `/api/auth/logout` · GET `/api/auth/me` | — |

## 7. Live demo build
`client/src/demo/` holds a stand-in backend used only for the hosted demo (`npx vite build -c vite.demo.config.js`
builds one self-contained HTML file). When the page runs as a published Claude artifact it stores submissions in the
artifact's hosted database and photos in its asset storage; anywhere else it falls back to sample data in memory.
The production app does not use any of this: it talks to the Node.js server.

## 8. Ideas for next steps
- Confirmation email to contributors (e.g. Gmail API or SendGrid) and a "needs changes" email with a link to resubmit
- Wire in the exact screens from your Claude Artifacts mockup (styles are all in `client/src/styles.css`)
- Monthly "issue" grouping and an export of selected stories
