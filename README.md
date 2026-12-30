# Smart Home Gardening and Decoration System

A React Native (Expo) Android app with a Node.js API and a MongoDB database. Home owners get flower advice for their city and season, book gardeners, plan ceremony decor and send bouquets; gardeners and decorators manage the work that comes to them; an admin looks after accounts. The app has its own secure sign-in (bcrypt passwords, signed JWT session tokens, emailed reset codes, Google sign-in).

![Home page of the web app](pics/web-home.png)

![Four phone screens: home, planting calendar, ceremony planner and bouquet builder](pics/phone-screens.png)

| Garden visits | Ceremony decor |
|---|---|
| ![List of booked garden visits](pics/web-bookings.png) | ![Decor plans with a decorator's quote](pics/web-decor.png) |
| **Seasonal guide** | **Flower library** |
| ![Seasonal guide with this week's weather](pics/web-seasonal.png) | ![Flower library with search and filters](pics/web-explore.png) |

The [one-page summary](Smart_Home_Gardening_OnePager.pdf) covers what the app does and what is planned next.

## Modules

| # | Module | What's included |
|---|--------|-----------------|
| 1 | **Account and Roles** | Email/password and **Google** sign-in for 4 roles: home owner, gardener and decorator sign up in the app; admins are seeded or promoted by another admin · profile and saved addresses · garden profile · professional profile (skills, rate, days, service areas) · separate screens for each role · password reset with a 6-digit emailed code · change password · admin user management and suspension (ends the user's sessions) |
| 2 | **Flower Knowledge Base** | 39-flower catalogue · care guides, precautions and common problems · search and filters · favourites · "Flora" care chatbot |
| 3 | **Seasonal Recommender** | In-season flowers · city and climate matching (17 Pakistani cities, 4 climate zones) · live weather tips (Open-Meteo) · space and sunlight suitability · 12-month seasonal calendar |
| 4 | **Garden Service Booking** | 8 garden services · choose a gardener or "any available gardener" nearby · 2-hour time slots up to 3 weeks ahead (no double booking) · address, garden size, notes and photos · line-by-line price estimate (size, extras, visit fee, 10% weekday discount) · gardener accepts, declines, starts and completes visits · reschedule or cancel until 12 hours before · activity timeline |
| 5 | **Ceremony Decor Planner** | Six-step planner for mehndi, nikah, baraat, walima, engagement, birthday, anniversary and corporate events · 9 decor themes scored for the event, budget, season and venue · stage, entrance, aisle, ceiling, centrepiece, photo booth and petal choices · flower, petal, garland and cost estimate with saving ideas · inspiration photos · request a decorator, who quotes or declines, then marks the event complete |
| 6 | **Bouquet & Gift Builder** | 9 ready-made bouquets by occasion · build your own (flowers and colours, greenery, wrapping, ribbon, size) with a live preview and price · save favourite designs · checkout with greeting card, recipient, address, delivery date and time window, surprise option and gift add-ons · order tracking (placed, preparing, out for delivery, delivered) · change delivery, edit the card, cancel or reorder · decorators act as florists and move orders forward |

All prices are in Pakistani rupees (for example Rs 4,500). The default city everywhere is Islamabad.

```
.
├── backend/              Express API + MongoDB (Mongoose)
│   ├── public/images/    Flower and hero photos served to the app
│   ├── uploads/          Photos people upload (served at /uploads, git-ignored)
│   └── src/
│       ├── routes/       auth, googleAuth, profile, admin, flowers, seasonal, chat, bookings, decor, gifts
│       ├── models/       User, Booking, DecorPlan, DecorRequest, GiftOrder, GiftDesign
│       ├── services/     recommender, seasons, weather, chatbot, bookings, decorCatalog, decorPlanner, giftsCatalog, mailer, tokens
│       ├── middleware/   auth (JWT check, roles), upload (Multer)
│       ├── data/         flowers, cities, demo users and seed/ (demo bookings, plans, orders)
│       └── scripts/      localMongo (local database), reset (npm run reset-db)
├── frontend/             Expo SDK 58 app (Expo Router, TypeScript)
│   └── src/              app/ (one file per screen), components/, screens/, context/, hooks/, lib/
├── scripts/              setup.js (npm run setup), dev.js (npm start: emulator + MongoDB + API + web app + Expo), shared.js
└── .mongo-data/          Local database files (created on first run, git-ignored)
```

## Setting up on a new PC

1. **Install the tools**
   - **Node.js 20.19 or newer** (the 22 LTS installer from [nodejs.org](https://nodejs.org) is a good choice). Check with `node -v`.
   - **Git** from [git-scm.com](https://git-scm.com).
   - **Android Studio** from [developer.android.com/studio](https://developer.android.com/studio). On first launch let it install the Android SDK. Then open **Device Manager → Create virtual device**, pick **Pixel 7a**, choose the **API 35** system image (download it if asked) and finish. Start it once from Device Manager to check it boots, then close it.
   - MongoDB does **not** need to be installed (see [Database](#database-mongodb)).
2. **Get the code**: `git clone <repo-url>` and `cd` into the folder (or copy the project folder over).
3. **Set up the project** from the project folder: `npm run setup`. It installs the packages, creates `backend/.env`, downloads the local MongoDB and checks the Android tools, then tells you if anything is missing. It is safe to run again: it never overwrites `backend/.env` or your data.
4. **Optional keys**: every setting in `backend/.env` is optional for local use. Fill in SMTP and Google keys when you want real emails and real Google sign-in (see below), or copy `backend/.env` from the old PC. It is not in Git because it holds secrets.
5. **Start everything**: `npm start` (or double-click `Start_Server.bat`). The first run installs Expo Go on the emulator, so give it a few minutes. This starts everything: database, API, Android app and web app (http://localhost:4000). On a PC without Android Studio use `npm run web` for the web app only.
6. Sign in with a [demo account](#demo-accounts).

If `npm start` can't find the Android SDK, set `ANDROID_HOME` to the SDK folder (on Windows the default is `%LOCALAPPDATA%\Android\Sdk`) and open a new terminal.

## Running the app

```bash
npm start    # (or: npm run dev, or double-click Start_Server.bat)
```

`npm start` will:
1. Use a connected device, or boot your first Android emulator (to pick one: `$env:AVD="Pixel_7a"; npm start` in PowerShell, or `AVD=Pixel_7a npm start` in bash).
2. Start a **local MongoDB** on port 27017 with its data in `.mongo-data/`. The first run downloads the MongoDB server once (a few hundred MB, cached afterwards) and says so in the terminal. Skipped when `MONGODB_URI` is set in `backend/.env` or a MongoDB is already running on 27017.
3. Start the API on port 4000 (restarts when you edit `backend/src`). On an empty database it creates the demo accounts and demo data for every module.
4. Build the web app when the code changed since the last build (about a minute, while the emulator boots). The API serves it at **http://localhost:4000**, so the phone app and the web app run side by side on the same data.
5. Run `expo start --android`, which installs **Expo Go** on the emulator the first time and opens the app.

Press **Ctrl+C** to stop. `Stop_Server.bat` force-stops anything still running on ports 4000, 8081 and 27017.

### Other scripts

| Command | Purpose |
|---|---|
| `npm run setup` | Prepare a new PC: packages, `backend/.env`, local MongoDB and Android check |
| `npm run backend` | API only (needs a MongoDB: run `node backend/src/scripts/localMongo.js`, or set `MONGODB_URI`) |
| `npm run frontend` | Expo only |
| `npm run emulator` | Boot the Android emulator only |
| `npm run reset-db` | Wipe the database and uploaded photos, then restore the demo data. Works while the app is running (everyone signs in again) |
| `npm run typecheck` | TypeScript check of the app |

## Run the web app

The same app also runs in a browser, with no phone or emulator needed.

```bash
npm run web       # (or double-click Start_Web.bat)
```

`npm run web` builds the web app into `frontend/dist` (about a minute), starts the local MongoDB and the API, and opens **http://localhost:4000**: the API serves the app and its data from the same address. Every page has its own address, so links, bookmarks, reloading and the browser's Back and Forward buttons all work. Windows 1024 px and wider get a sidebar layout; narrower windows and phones get the phone layout with the bottom tab bar. Press **Ctrl+C** to stop. After changing the app's code, run `npm run web` (or `npm start`) again to rebuild.

| Command | Purpose |
|---|---|
| `npm run web` | Build the web app and serve it with the API at http://localhost:4000 (same as `Start_Web.bat`) |
| `npm run web:dev` | Expo's web dev server with hot reload (it prints its address, usually http://localhost:8081). The API must already be running on port 4000, for example from `npm run web` or `npm start` in another terminal |
| `npm run build:web` | Only build `frontend/dist`. A running API serves the new build at once |

## Demo accounts

| Role | Name | Email | Password |
|---|---|---|---|
| Home owner | Sara Ahmed | sara@demo.com | Demo12 |
| Gardener | Ali Raza | ali@demo.com | Demo12 |
| Decorator | Hina Malik | hina@demo.com | Demo12 |
| Admin | System Admin | admin@shgds.app | Admin1 |

Also: usman@demo.com and ayesha@demo.com (home owners), bilal@demo.com (gardener) and zara@demo.com (decorator, suspended), all with `Demo12`. Everyone is in Islamabad. On the Sign-in screen, **Use a demo account** opens a list of the main accounts; tap one to sign in.

The demo data is ready to show every module:
- **Sara** has a garden profile, favourite flowers and a default address; garden visits with Ali (one confirmed, one waiting for Ali, one completed, one cancelled); two decor plans (her Mehndi, already quoted by Hina, and a Walima with no decorator yet); bouquet orders (upcoming, delivered and cancelled) and a saved bouquet design.
- **Ali** sees Sara's request plus Ayesha's open "any gardener" lawn request.
- **Hina** sees decor requests (Usman's Nikah waiting for a quote, Sara's accepted Mehndi, Ayesha's declined birthday) and bouquet orders to prepare, including one due today.

New passwords need at least 6 characters, with letters and numbers (no maximum length).

## Database (MongoDB)

- **Local by default:** nothing to install or configure. `npm start` runs a real MongoDB server (via `mongodb-memory-server`) that saves to `.mongo-data/`, so data survives restarts.
- **MongoDB Atlas or an installed MongoDB:** set `MONGODB_URI` in `backend/.env` (see `backend/.env.example`), e.g. `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/smart_home_gardening`. In Atlas, allow your IP under **Network Access**. `npm start` then skips the local database.
- Collections: `users` (with embedded addresses, garden profile, professional profile and favourites), `bookings`, `decorplans`, `decorrequests`, `giftorders` and `giftdesigns`. Flowers, cities, services, decor themes and bouquet templates are fixed reference data in the code (`backend/src/data/` and `backend/src/services/`).
- Models live in `backend/src/models/`. Demo data is seeded by `backend/src/data/seed/` only when a collection is empty, so restarts never duplicate it.
- `npm run reset-db` drops the database and uploaded photos and seeds everything again.

## Authentication

- Passwords are hashed with **bcrypt**. Signing in returns a **JWT** (valid 30 days) that the app keeps in **SecureStore** and sends as `Authorization: Bearer …`.
- The signing key comes from `JWT_SECRET` in `backend/.env`; without it a random key is generated once and saved in `backend/data/.jwt-secret` (git-ignored), so sessions survive restarts.
- Changing or resetting a password, or an admin suspending the account, ends all existing sessions. Changing the password keeps the current device signed in.
- Registration can't create admins. Sign-in is limited to 10 failed attempts per email per 15 minutes.
- If the API can't be reached, a signed-in user stays signed in with the last known profile.

### Password reset codes and email (SMTP)

"Forgot password?" sends a **6-digit code** valid for 15 minutes (5 tries). The answer is the same whether or not the email has an account. Entering the code with a new password signs the person straight back in.

- **Without SMTP settings (development):** no email is sent. The code is printed in the API console and shown in the app in a clearly labelled *Development only* note. With `NODE_ENV=production` (set it on any shared deployment) this shortcut is off and password reset needs SMTP.
- **To send real emails**, add to `backend/.env`:

  ```
  SMTP_HOST=smtp.gmail.com
  SMTP_PORT=587
  SMTP_USER=you@gmail.com
  SMTP_PASS=your-app-password
  MAIL_FROM="Smart Home Gardening <you@gmail.com>"
  ```

  For Gmail, turn on 2-Step Verification and create an **App Password** (Google Account → Security → App passwords); your normal Gmail password won't work. Any other SMTP provider works too. Restart `npm start` after editing `.env`.

### Google sign-in

**Continue with Google** opens Google's sign-in page in the browser. The API exchanges the code (the client secret stays on the server), verifies Google's ID token itself, and either signs the person in (linking an existing account with the same email) or, for a first-time Google user, asks for role and city on a *Finish setting up your account* screen. It works in Expo Go, with no native build or SHA-1 needed.

Set it up in the [Google Cloud Console](https://console.cloud.google.com):
1. Create (or pick) a project. Under **APIs & Services → OAuth consent screen**, choose *External*, fill in the app name and your email, and add yourself as a test user while the app is in testing.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**.
3. Under **Authorized redirect URIs** add `http://localhost:4000/api/auth/google/callback`.
4. Copy the client ID and secret into `backend/.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then restart.

Without these settings, `npm start` turns on a **local test page** that stands in for Google (pick a sample account or type any email; admin accounts are refused), so the whole flow can be tried offline. It needs `GOOGLE_LOCAL_TEST=1`, which `npm start` sets, and is always off with `NODE_ENV=production`. On Android, Expo Go may land on its own home screen after the browser closes: reopen the app and sign-in completes (the API holds the result for 5 minutes).

## Notes

- `dev.js` runs `adb reverse` for ports 4000 and 8081, so the app (emulator or USB phone) reaches everything at `localhost`. If that fails it falls back to the emulator's host address `10.0.2.2`.
- To use another API port: `$env:PORT="5000"; npm start` (PowerShell) or `PORT=5000 npm start` (bash).
- To point the app at another server (for example a phone on the same Wi-Fi), set `EXPO_PUBLIC_API_URL` in `frontend/.env` (see `frontend/.env.example`).
- Uploaded photos (garden photos for bookings, inspiration photos for decor plans) are saved in `backend/uploads/` with **Multer** (JPEG, PNG, WebP or HEIC, up to 6 MB each) and served at `/uploads/…`.
- Weather comes from [Open-Meteo](https://open-meteo.com) (free, no key). When offline, the app falls back to climate averages.
- Flower and garden photos are from Wikimedia Commons; authors and licences are listed in `backend/public/images/CREDITS.md`.

## Troubleshooting

- **"Can't reach the server"**: check that the `[api]` lines appear in the terminal and that port 4000 is free.
- **`[db] Can't reach MongoDB`**: the database isn't running. Start everything with `npm start`, or check `MONGODB_URI` in `backend/.env` (for Atlas, also check Network Access).
- **First start seems stuck at "Starting local MongoDB"**: it is downloading MongoDB once; wait for it to finish. If the download fails, check your internet connection and run `npm start` again.
- **"MongoDB did not start" / port 27017 in use**: another program owns the port. Stop it, or set `MONGODB_URI` to that server.
- **Demo data looks wrong or half used**: run `npm run reset-db` to restore it.
- **Reset code never arrives**: without SMTP settings, codes are only shown in the app and the API console. With Gmail, make sure `SMTP_PASS` is an App Password and check Spam.
- **Google sign-in shows "redirect_uri_mismatch"**: add `http://localhost:4000/api/auth/google/callback` to the OAuth client's authorized redirect URIs.
- **"API already running — reusing it" but things look wrong**: an old API from a previous run is still alive. Run `Stop_Server.bat` and start again.
- **Emulator not found**: set `ANDROID_HOME` to your SDK path (default on Windows: `%LOCALAPPDATA%\Android\Sdk`), and make sure an AVD exists in Android Studio's Device Manager.
- **`npm install` fails**: check `node -v` is 20.19 or newer, delete the `node_modules` folders and run `npm install` again.
- **Stale bundle**: `cd frontend && npx expo start -c` clears Metro's cache.
