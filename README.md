# cook.it

**Design reviews where you stay the chef.** COM440 Frontiers in Computing, final project, Sababa Ahmed.

cook.it reviews an app screen, web page, poster or screenshot against the **style theme** the designer picks (Vibrant, Pastel, Minimal, Grungy, Compact, Corporate, or one the admin makes) and against **accessibility rules** (WCAG contrast and text size). The AI never changes the design on its own. Every suggestion is a card with a confidence level and a two-part **Why?** (the objective rule and the theme), and the designer chooses **Accept fix**, **Edit** or **Dismiss**.

The name comes from "let him cook": the AI gives you the ingredients, you make the final call.

## Features

| Area | What it does |
| --- | --- |
| Login | First name + shared password (designers) or admin password. Sessions with Express. Roles: admin, designer, viewer. |
| Projects | Personal, Brand or Team. A 3-step wizard: basics → style theme → optional brand rules (brand colors, smallest text size, notes) and WCAG level (AA or AAA). |
| Drop a design | Drag and drop or pick a PNG/JPG/WEBP/GIF (max 20 MB) into the frying pan. A loading state with jokes, then "served." |
| AI review | The browser measures the image on a canvas: main colors (k-means), background color, empty space, texture, and the contrast of every text line. The server's review engine turns those numbers into cards. |
| Accessibility checks | Text contrast against WCAG AA/AAA (large text has a lower target), tiny text (with Azure AI Vision), and a color-blindness preview (protanopia, deuteranopia, tritanopia, no color). |
| Theme fit | Each theme is a rubric with measurable targets: accent saturation, background lightness, number of accent colors, empty space, texture. Theme Fit score out of 100; accepted theme tweaks raise it. |
| Accept / Edit / Dismiss | Accepting recolors the design live (the "After" view). Edit opens a color picker with a live contrast check, a saturation slider, a text-size slider, or a note. Before/After toggle. Dismiss shows a toast with Undo and an optional "Tell us why?". Every decision can be undone. |
| Theme switch | Click the theme badge → "Re-evaluate against Minimal? Your accepted changes will stay." Objective cards stay, marked "Stayed the same". Theme cards are replaced. |
| Team review | Socket.IO: everyone on the same design sees decisions instantly, sees who else is there, and can pin handwritten-style notes on the design. |
| Accessible UI | Voice commands ("accept 2", "edit 1", "dismiss 3", "read all", "undo", "before", "after") with the Web Speech API, read-aloud of each card, keyboard shortcuts (J/K move, A accept, E edit, D dismiss, B before/after, R read), a high-contrast + large-text mode, skip link, labelled controls, reduced motion respected. |
| Admin | Accepted / Edited / Dismissed percentages with counts, breakdown by kind of tweak, dismiss reasons from the toast, people (change role, turn an account off), AI settings (Vision, OpenAI, voice, confidence threshold) and a theme rubric editor. |
| Download | Download the "cooked" version (original + your accepted color changes) as a PNG. |

### Azure AI

**Azure AI Vision is the Azure service this project uses** (set it up as shown in *Set up Azure AI Vision* below). The app still runs without keys, as a fallback: the browser measures colors and contrast and finds likely text areas with a heuristic, and the review engine writes the explanations. If you add keys to `.env`:

* **Azure AI Vision** (Image Analysis 4.0, `read` + `caption`) finds every real line of text with its bounding box. Cards then name the exact line ("Make "live trio · small plates" readable"), confidence goes up, and tiny-text checks turn on.
* **Azure OpenAI** (any chat deployment, e.g. gpt-4o-mini) rewrites the theme half of each "Why?" in friendly language and writes a two-sentence summary that appears over the canvas.

Admins can switch either one off in the Admin page.

## Tech

* **Front end:** React 18 + Vite, plain CSS (one visual style from the hi-fi mockups), Canvas API for image analysis and the recolored preview, Web Speech API.
* **Back end:** Node.js, Express, express-session, Socket.IO, Multer for uploads.
* **Storage:** a JSON file (`data/db.json`) plus uploaded images in `data/uploads/`, written atomically.
* **Hosting:** Docker on the class Azure VM, port **8054**.

```
server/
  server.js   routes, login, uploads, Socket.IO
  review.js   the review engine (rules → suggestion cards, Theme Fit score)
  themes.js   default theme rubrics
  azure.js    optional Azure AI Vision + Azure OpenAI calls
  color.js    WCAG contrast, HSL, Lab color math
  store.js    JSON-file storage
client/src/
  pages/      Login, Dashboard, NewProject, Upload, Review, Reviews, Themes, Admin
  lib/        analyze.js (image measurements), recolor.js (After view),
              pipeline.js, speech.js, color.js
```

## Run it on your computer

Needs Node.js 20 or newer.

```bash
cp .env.example .env        # then set SHARED_PASSWORD, ADMIN_PASSWORD, SESSION_SECRET
npm install
npm run build               # builds the React app into dist/
npm start                   # http://localhost:8054
```

For front-end work with hot reload, run `npm start` in one terminal and `npm run dev` in another, then open http://localhost:5173.

## Set up Azure AI Vision (required Azure service)

1. Go to https://portal.azure.com and sign in with your college account (Azure for Students).
2. **Create a resource** → search **Computer Vision** → **Create**.
3. Resource group: make a new one called `cookit`. Region: **East US** (it supports captions). Name: e.g. `cookit-vision`. Pricing tier: **Free F0** (20 calls a minute, 5,000 a month).
4. **Review + create** → **Create**, then **Go to resource**.
5. Open **Keys and Endpoint**. Copy **KEY 1** and the **Endpoint**.
6. Put them in `.env` on the VM:
   ```
   AZURE_VISION_ENDPOINT=https://cookit-vision.cognitiveservices.azure.com/
   AZURE_VISION_KEY=paste-key-1-here
   ```
7. Restart: `docker compose up -d`. In the app, the Admin page shows "keys found", and every review shows **READ BY AZURE AI VISION** in the top bar.

Azure OpenAI is optional and works the same way (create an **Azure OpenAI** resource, deploy a model such as gpt-4o-mini, and copy its endpoint, key and deployment name into `.env`).

## Deploy on the class VM (port 8054)

From your Mac, in the folder with the zip:

```bash
scp -i ~/Downloads/sababa.pem cookit.zip sababa@20.84.55.10:~
ssh -i ~/Downloads/sababa.pem sababa@20.84.55.10
```

On the VM:

```bash
cd ~
python3 -m zipfile -e cookit.zip .     # creates ~/cookit (the VM has no unzip)
cd cookit
cp .env.example .env && nano .env      # set the passwords (and Azure keys if you have them)
docker compose up -d --build
docker compose logs -f                 # Ctrl+C to stop watching
```

Open **http://20.84.55.10:8054**. To update later: copy the new zip, run the same unzip command in `~`, then `cd cookit && docker compose up -d --build`. Your data stays in `~/cookit/data`.

## GitHub

The project lives in a private GitHub repo with `cs-frontiers` added as a collaborator. `.env`, `node_modules`, `dist` and `data` are not committed (see `.gitignore`); Docker builds the front end on the VM.

## How to try it in 2 minutes

1. Log in with any first name and the shared password. Tick **Sign in as admin** and use the admin password to see the Admin page.
2. **+ New project** → Brand → pick Vibrant → add a brand color → **Create and drop a design**.
3. Click **No file? Try the Jazz Night poster**. Watch it cook.
4. On the review: accept the subtitle fix and watch the poster change; flip **Before / After**; **Edit** a color and watch the contrast check; **Dismiss** one and pick a reason.
5. Click the theme badge, choose **Minimal**, and re-evaluate. The accessibility cards stay.
6. Open the same review in a second browser (log in as someone else), click **Add note** and pin a note. It shows up live in the first window.
7. Open **Admin** to see your decisions in the charts.

## Human-centered AI choices

Based on the guidelines in my research paper (Amershi et al., 2019; Shneiderman, 2020):

* The AI suggests, the person decides: nothing changes without Accept or Edit, and everything can be undone.
* Every card says how sure it is and why, split into the objective rule and the subjective theme.
* Low-confidence cards can be hidden by the admin (default under 60%).
* Dismiss reasons are collected (optional, one tap) so the themes can be improved.
* Accessibility rules are separate from taste: switching themes never removes them.
