# Подкидной дурак — онлайн

Real-time multiplayer browser game of Durak, built with JavaScript, Node.js and WebSockets.

**Live demo:** https://durak-web-6bui.onrender.com/

## Features

- **Online multiplayer:** play with 2–6 players.
- **Room system:** create a room and invite other players using a room code.
- **Real-time gameplay:** game state is synchronized between all players through WebSockets.
- **36-card deck:** cards from 6 to Ace in four suits.
- **Custom card illustrations:** individual SVG card faces and card back.
- **Game rules:** attacking, defending, throwing in cards, beating cards and picking up cards.
- **Trump suit:** determined at the beginning of each game.
- **Player reconnection:** reconnect to an existing room after refreshing the page, while the server is still running.
- **Room chat:** exchange messages with other players.
- **Responsive interface:** designed for desktop and mobile browsers.
- **Server-side validation:** game actions are validated by the server. Opponents' cards are never sent to other players.

## Technology stack

| Component | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js |
| Communication | WebSocket |
| Card graphics | SVG |
| Testing | Node.js test runner |

No frontend framework or external npm dependencies are required for the game server.

## Project structure

```text
durak_web/
├── server/
│   ├── package.json
│   ├── src/
│   │   ├── index.js
│   │   ├── game.js
│   │   └── websocket.js
│   └── test/
│       └── game.test.js
│
├── web/
│   ├── index.html
│   ├── favicon.ico
│   ├── assets/
│   │   └── cards/
│   ├── src/
│   │   ├── main.js
│   │   ├── cards.js
│   │   └── style.css
│   └── test/
│
├── tools/
│   ├── generate_cards.py
│   └── requirements.txt
│
├── .gitignore
├── start-server.sh
├── start-server.bat
└── README.md
```

## Requirements

- Node.js 20 or newer.
- A modern web browser.

## Run locally

Clone the repository:

```bash
git clone https://github.com/vms2020/durak_web.git
cd durak_web
```

Start the server:

**Linux:**

```bash
cd server
node src/index.js
```

**Windows PowerShell:**

```powershell
cd server
node src/index.js
```

The server listens on port `8080` by default.

To use a different port on Linux:

```bash
PORT=8765 node src/index.js
```

Open the game in your browser:

```text
http://localhost:8080
```

The Node.js server serves the browser application and handles WebSocket connections.

## Game rules

This project implements the Russian-style throw-in Durak card game.

- 2–6 players.
- A 36-card deck, from 6 to Ace.
- Each player receives six cards.
- The player holding the lowest trump card starts the game.
- An attacking card can be beaten by a higher card of the same suit or by a trump card.
- A trump card can only be beaten by a higher trump card.
- Other players may throw in cards matching ranks already on the table.
- The defending player can either beat all attacking cards or take them.
- Players draw cards from the deck after a round until they have six cards, while cards remain in the deck.
- The last player holding cards when the deck is empty loses.

## Game state and reconnecting

The server is authoritative: it maintains the game state and validates player actions.

Player hands are private. Other players receive only the number of cards in each opponent's hand.

Room state, chat messages and active games are stored in server memory. They are not persisted to disk or a database.

**Important:** restarting the server clears all rooms and unfinished games. Reconnection is possible only while the corresponding room still exists on the running server.

## Testing

Run server tests:

```bash
cd server
node --test
```

Run browser-side checks:

```bash
cd web
npm run check
```

## Deployment

The application can be deployed as a Node.js Web Service on [Render](https://render.com/).

Recommended configuration:

| Setting | Value |
|---|---|
| Runtime | Node |
| Build command | `npm install` (if required by the configured service) |
| Start command | `node server/src/index.js` |
| Environment | `PORT` provided by the hosting platform |

The server serves both the browser application and WebSocket connections from the same origin.

For production use, configure HTTPS and WSS through the hosting provider.

## Limitations

- Game rooms exist only in server memory.
- Restarting the server removes all active rooms and games.
- There is no persistent user account system.
- There is no database for chat history or game history.
- Players can reconnect only while their room remains available on the server.

## License

No license has been specified yet.

