# One Million Checkboxes — Checkers vs Uncheckers

![Badge](https://img.shields.io/badge/Checkboxes-1%2C000%2C000-blue)
![Badge](https://img.shields.io/badge/Factions-2-red)
![Badge](https://img.shields.io/badge/Stack-Node%20%7C%20Redis%20%7C%20Socket.IO-green)

A real-time, multiplayer browser game where two factions battle over one million checkboxes.

- **Checkers** can only check boxes
- **Uncheckers** can only uncheck them

Built with virtual scrolling to handle 1,000,000 DOM nodes without breaking your browser.

---

## Features

- **1 Million Checkboxes** — Rendered via virtual scrolling (only visible rows exist in the DOM)
- **Two Factions** — Pick a side on connect: Checker ✅ or Unchecker ❌
- **Role Enforcement** — Client-side and server-side validation prevent role violations
- **Real-time Sync** — Socket.IO + Redis Pub/Sub keeps all clients in sync, even across multiple server instances
- **Live Stats** — Header shows active Checkers, Uncheckers, scroll position, and rendered count
- **Redis Persistence** — Checkbox state and role counts survive server restarts

---

## Tech Stack

| Layer | Tech |
|-------|------|
| Backend | Node.js, Express, Socket.IO |
| Real-time | Socket.IO |
| Pub/Sub & State | Redis (ioredis) |
| Frontend | Vanilla HTML/CSS/JS |
| Virtual Scroll | Custom implementation with absolute positioning |

---

## Prerequisites

- Node.js 18+
- Redis running locally on port 6379

---

## Installation

```bash
# Clone / navigate to the project
cd one-million-checkboxes

# Install dependencies
npm install express socket.io ioredis
```

---

## Running

```bash
# Start Redis (if not already running)
redis-server

# Start the app
node index.js
```

Open http://localhost:4000 in your browser.

---

## Running Multiple Instances

For testing multi-port sync:

```bash
# Terminal 1
PORT=4000 node index.js

# Terminal 2
PORT=4001 node index.js
```

Both instances share state via Redis. Connect to different ports and watch the role counts and checkbox states stay synchronized in real time.

---

## Project Structure

```
.
├── index.js              # Express server + Socket.IO handlers
├── redis-connection.js   # Redis client, publisher, subscriber setup
├── public/
│   └── index.html        # Frontend (virtual scroll, role picker, Socket.IO client)
└── README.md
```

---

## How It Works

### Virtual Scrolling

The viewport only renders checkboxes visible within the scroll container plus a small buffer. A 1px-tall spacer div creates the full scrollable height. As you scroll, the app calculates the visible row range, fetches the corresponding 5,000-checkbox chunks from the server, and re-renders the viewport.

### Role System

On page load, a modal blocks interaction until a role is chosen.

- The server stores the socket-to-role mapping in memory and persists global role counts in Redis.
- When a checkbox is toggled, the server validates the action against the user's role.
- Violations emit an error toast and revert the UI.

### Multi-Instance Sync

Checkbox changes are published to `internal-server:checkbox:change` via Redis. All server instances subscribe and forward changes to their local Socket.IO clients.

Role counts are stored in a Redis Hash and broadcast via `internal-server:role-counts:update` so every instance's clients see live, accurate player counts.

---

## API Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /health` | Health check |
| `GET /roles/counts` | Current number of Checkers and Uncheckers |
| `GET /checkboxes/meta` | Total count and chunk size metadata |
| `GET /checkboxes/range?start=&count=` | Paginated checkbox state |
| `GET /checkboxes` | Legacy endpoint — returns first chunk |

---

## Socket.IO Events

### Client → Server

| Event | Payload | Description |
|-------|---------|-------------|
| `client:role:select` | `"checker"` or `"unchecker"` | Pick a faction |
| `client:checkbox:change` | `{ index, checked }` | Toggle a checkbox |

### Server → Client

| Event | Payload | Description |
|-------|---------|-------------|
| `server:role:counts` | `{ checker, unchecker }` | Live player counts |
| `server:checkbox:change` | `{ index, checked }` | Remote checkbox update |
| `server:error` | `{ message }` | Role violation or other error |

---

## Roadmap

- [x] 1 million virtual checkboxes
- [x] Checkers vs Uncheckers role system
- [x] Redis-backed multi-instance sync
- [ ] Powerups — Random drops on toggle (clear row, clear column, area blast, etc.)
- [ ] Scoreboard / leaderboard
- [ ] Spectator mode

---

## License

MIT — do whatever you want. Just don't check all million boxes by yourself.