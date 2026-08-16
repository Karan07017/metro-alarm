# 🚇 Metro Alarm

**A hybrid GPS + time-based wake-up alarm for metro commuters — fires one station before your stop, even when GPS dies underground.**

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-18+-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-38BDF8?logo=tailwindcss&logoColor=white)
![JWT](https://img.shields.io/badge/Auth-JWT-black?logo=jsonwebtokens&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

---

## 📖 About

Anyone who's dozed off on the metro and missed their stop knows the problem: normal alarms don't know where you are, and location apps rely on GPS — which is unreliable or completely dead underground.

**Metro Alarm** solves this with a **hybrid alerting engine**:

- 📡 When GPS signal is available, the app continuously tracks your live location and fires the alarm once you're within a configurable radius of your **trigger station**.
- ⏱️ When GPS fails (tunnels, weak signal) — or you manually pick **Time Based** mode — the app falls back to a **server-calculated ETA timer**, so the alarm still fires reliably based on expected travel time.

The alarm intentionally fires **one station before** the actual destination, giving you a full stop's worth of time to get ready to get off.

> **Note:** The app is currently operational for the **Yellow Line** only (Samaypur Badli ↔ Millennium City Centre Gurugram). Seed data exists for the Yellow Line's station order and per-gap travel times.

---

## ✨ Features

- 🔐 **User authentication** — register/login with JWT-based sessions, passwords hashed with `bcryptjs`
- 👤 **Guest mode** — a "Continue as Guest" flow issues a short-lived, credential-free JWT so users can try the app without registering (guests are restricted from History/Settings pages)
- 🚉 **Station search & selection** — searchable "from" / "to" station pickers with recent-station memory persisted in `localStorage`
- 🔀 **Two alarm modes** — GPS Based and Time Based, chosen up front on a dedicated mode-selection screen
- 📍 **Live GPS tracking** — continuous `watchPosition` tracking with real-time distance-to-station calculation via the Haversine formula
- ⏱️ **Automatic GPS → Time fallback** — if GPS errors out mid-journey, the app auto-switches to time-based tracking (preserving progress) and syncs the mode change back to the backend
- 🧮 **Server-side travel-time calculation** — trigger station and ETA are computed from seeded station order and real per-hop average travel time, summed across the route
- 🔔 **Multi-channel alarm firing** — Web Audio API tones, device vibration (Vibration API), and native browser notifications (Web Notifications API)
- 🔋 **Screen Wake Lock** — keeps the screen awake while an alarm is active, re-acquired automatically when the tab regains visibility
- ⚙️ **Background timer via Web Worker** — a dedicated worker ticks the countdown so time-fallback mode keeps checking even while the tab is less active
- 📜 **Alarm history** — past alarms grouped by day, with status badges (`pending` / `active` / `triggered` / `cancelled`)
- ⚙️ **Settings page** — view profile info and the current alarm's mode/destination, resume an active alarm, or log out
- 🔁 **Alarm persistence & restore** — on reload, the app re-fetches any pending/active alarm for the logged-in user and resumes tracking from where it left off
- 🍞 **Toast notifications & loading states** — polished, app-like UX across the client

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, Vite, Tailwind CSS, Framer Motion, Lucide Icons |
| **Backend** | Node.js, Express 5 |
| **Database** | MongoDB with Mongoose ODM |
| **Auth** | JWT (`jsonwebtoken`), `bcryptjs` for password hashing |
| **Browser APIs** | Geolocation API, Web Notifications API, Web Audio API, Vibration API, Screen Wake Lock API, Web Workers |
| **Dev Tools** | ESLint, Nodemon |

---

## 🏗️ Project Architecture / Working

```
┌─────────────────────┐        REST API (JSON + JWT)        ┌─────────────────────┐
│     React Client     │ ───────────────────────────────────▶│    Express Server    │
│  (Vite + Tailwind)   │◀─────────────────────────────────── │                      │
└─────────┬───────────┘                                       └──────────┬──────────┘
          │                                                              │
          │ Geolocation / Notifications /                               │ Mongoose
          │ Web Audio / Vibration / Wake Lock / Web Worker              ▼
          ▼                                                    ┌──────────────────┐
   Device Browser APIs                                          │      MongoDB       │
                                                                  │ Users · Stations   │
                                                                  │ Alarms · TravelTime│
                                                                  └──────────────────┘
```

**Flow summary:**

1. User authenticates (or continues as guest) → JWT is stored in `localStorage`.
2. User picks a mode (**GPS** or **Time Based**) and selects `from` / `to` stations.
3. On alarm creation, the backend computes the **trigger station** (one stop before the destination), sums per-hop travel times from the `TravelTime` collection to get the total ETA, and cancels any previous pending/active alarms for the user.
4. When the user starts the journey, the server stamps `startTime` and computes `expectedArrivalTime`.
5. On the client, the live-tracking screen either:
   - watches live GPS position and compares Haversine distance to the trigger station's coordinates, **or**
   - counts down to `expectedArrivalTime` (via a Web Worker timer) if GPS fails or Time Based mode was selected.
6. When the condition is met, the alarm fires (sound + vibration + notification) and the alarm's status is updated to `triggered` on the backend.

---

## 📂 Folder Structure

```
metro-alarm/
├── client/                          # React frontend (Vite)
│   ├── src/
│   │   ├── components/
│   │   │   ├── Auth.jsx             # Login / Register / Guest login
│   │   │   ├── AlarmSetup.jsx       # Station selection & alarm creation
│   │   │   ├── StartJourney.jsx     # Confirm/start screen before tracking begins
│   │   │   ├── GpsTest.jsx          # Live tracking screen (GPS + time-fallback logic)
│   │   │   ├── MetroLine.jsx        # Visual progress indicator
│   │   │   └── ui/                  # Reusable UI primitives (Button, Card, Modal, Toast, Navbar, etc.)
│   │   ├── pages/
│   │   │   ├── ModeSelect.jsx       # GPS vs Time Based mode picker
│   │   │   ├── HistoryPage.jsx      # Past alarms grouped by day
│   │   │   └── SettingsPage.jsx     # Profile & current alarm info
│   │   ├── workers/timerWorker.js   # Background countdown timer for time-fallback mode
│   │   ├── hooks/useLocalStorage.js
│   │   ├── Audio.js                 # Web Audio alarm tone + vibration helper
│   │   ├── config.js                # API base URL config
│   │   └── App.jsx                  # App shell / screen routing state machine
│   └── .env.example
│
├── server/                          # Express backend
│   ├── controllers/
│   │   ├── authController.js        # register / login / guest login
│   │   ├── alarmController.js       # create / start / list / update alarms
│   │   ├── stationController.js     # list stations
│   │   └── db.js                    # MongoDB connection
│   ├── models/
│   │   ├── User.js
│   │   ├── Alarm.js
│   │   ├── Station.js
│   │   └── TravelTime.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── alarmRoutes.js
│   │   └── stationRoutes.js
│   ├── middleware/authMiddleware.js # JWT verification (supports guest tokens)
│   ├── utils/
│   │   ├── calculateTravelTime.js   # Trigger station + route ETA computation
│   │   ├── estimateTravelMinutes.js # Deterministic hop-time estimate from coordinates
│   │   └── haversineDistance.js     # Great-circle distance helper
│   ├── seed/                        # Station & travel-time seed scripts (Yellow Line active)
│   │   ├── seed.js
│   │   ├── seedTravelTime.js
│   │   └── stationsData.js
│   ├── server.js                    # App entry point
│   └── .env.example
│
└── .gitignore
```

---

## ⚙️ Installation & Setup

### Prerequisites
- Node.js **≥ 18**
- A MongoDB connection string (local instance or MongoDB Atlas)

### Clone the repo
```bash
git clone https://github.com/<your-username>/metro-alarm.git
cd metro-alarm
```

### Install backend dependencies
```bash
cd server
npm install
```

### Install frontend dependencies
```bash
cd ../client
npm install
```

---

## 🔑 Environment Variables

**`server/.env`** (copy from `server/.env.example`)

| Variable | Description |
|---|---|
| `PORT` | Port the Express server runs on (default `5000`) |
| `MONGO_URI` | MongoDB connection string |
| `JWT_SECRET` | Secret used to sign JWT tokens |
| `CLIENT_URL` | Allowed frontend origin(s) for CORS — comma-separated for multiple |

**`client/.env`** (copy from `client/.env.example`)

| Variable | Description |
|---|---|
| `VITE_API_URL` | Base URL of the backend API (e.g. `http://localhost:5000`) |

---

## ▶️ Running the Project

### 1. Seed the database (stations + travel times)
```bash
cd server
node seed/seed.js
node seed/seedTravelTime.js
```

### 2. Start the backend
```bash
cd server
npm run dev      # nodemon (development)
# or
npm start        # node (production)
```

### 3. Start the frontend
```bash
cd client
npm run dev
```

The client runs at `http://localhost:5173` and talks to the API at the URL set in `VITE_API_URL`.

---

## 🔌 API Endpoints

All `/api/alarms` routes require a `Bearer` JWT token in the `Authorization` header (real user **or** guest token).

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/register` | Create a new user account |
| `POST` | `/api/auth/login` | Log in and receive a JWT |
| `POST` | `/api/auth/guest` | Start a guest session (no credentials, short-lived JWT) |
| `GET` | `/api/stations` | List all metro stations, sorted by line order |
| `POST` | `/api/alarms` | Create a new alarm (computes trigger station & ETA, cancels prior pending/active alarms) |
| `GET` | `/api/alarms` | Get all alarms for the logged-in user |
| `PATCH` | `/api/alarms/:id/start` | Start a pending alarm (stamps `startTime` / `expectedArrivalTime`) |
| `PATCH` | `/api/alarms/:id/mode` | Update `triggerMode` (`gps` ↔ `time-fallback`) |
| `PATCH` | `/api/alarms/:id` | Update alarm status (`pending` / `active` / `triggered` / `cancelled`) |

---

## 🔄 Application Flow

### 📍 GPS Mode
1. On starting the journey, the client begins `navigator.geolocation.watchPosition`.
2. Every position update calculates the Haversine distance between the device and the **trigger station's coordinates**.
3. When the distance drops to or below `triggerDistance` (default `500` m), the alarm fires — sound, vibration, and a browser notification.

### ⏱️ Time Fallback Mode
Activated automatically if a GPS error occurs, or manually if **Time Based** mode is selected up front.
1. The client ignores live position and instead compares the current time against the server-issued `expectedArrivalTime`.
2. A Web Worker ticks a background countdown once per second and posts a `TRIGGER` message when the target time is reached.
3. When the current time reaches `expectedArrivalTime`, the alarm fires the same way it does in GPS mode.

**Mid-journey handoff:** If GPS mode was selected but a location error occurs mid-journey, the app captures the current progress, computes a synced start/end time so the countdown continues from where GPS left off, automatically switches to time-fallback, and syncs the new `triggerMode` back to the server — so the fallback persists across a page reload.

---

## ⚠️ Known Limitations

- **No reliable background execution.** Browsers throttle or suspend JS (timers, `watchPosition`, `AudioContext`) when the tab is minimized, backgrounded, or the screen is locked — the alarm can fire late or not at all in that state, most noticeable on mobile.
- The **Screen Wake Lock** only keeps the screen on while the tab is active; it's auto-released once the tab is hidden.
- A fully reliable fix would require a **service worker with the Push API** for true OS-level background delivery.
- Currently limited to a **single metro line** (Yellow Line) — cross-line routing is explicitly rejected by the backend.

---

## 🚧 Future Enhancements

- 🗺️ Support for multiple Delhi Metro lines with automatic route selection and interchange handling
- 🔔 Push notifications via a service worker for true background alarm delivery
- 🧪 Automated unit and integration test coverage
- 📍 Live metro arrival/delay integration using official or third-party transit APIs
- ⭐ Save and manage favorite routes for one-tap alarm creation
- 📊 Travel history and analytics dashboard
- ⏱️ Personalized walking/safety buffer before reaching the destination
- 🌐 Progressive Web App (PWA) support with offline capability and installability
- 📱 Native Android/iOS app (Capacitor or React Native) for reliable background alarms

---

## 🚀 Deployment

- **Frontend:** Deployable as a static Vite build (e.g. Vercel, Netlify) — set `VITE_API_URL` to the deployed backend URL.
- **Backend:** Deployable to any Node host (e.g. Render, Railway) — set `MONGO_URI`, `JWT_SECRET`, and `CLIENT_URL`. CORS is pre-configured to also allow any `*.vercel.app` preview deployment.

---

## 👤 Author

**Karan Arya**
- GitHub: [@Karan07017](https://github.com/Karan07017)
- LinkedIn: [Karan Arya](https://www.linkedin.com/in/karan-arya1797/)

---

## 📄 License

This project is licensed under the MIT License.

---

<div align="center">

### ☕ Made with sleepless nights, endless debugging, and way too much caffeine.

**Crafted by Karan Arya ❤️**

</div>