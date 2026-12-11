# Peepeedef Discord Coordinator

A small Discord bot/API that maintains **one private Forum thread per player per game world** and edits the thread's starter message with a current grouped attack summary.

## What it does

- Accepts current incoming-attack snapshots from Peepeedef.
- Groups attacks by target village coordinates.
- Creates one Forum thread for a player/world when needed.
- Updates the existing starter message instead of posting a new message for every poll.
- Shows an empty report when the current snapshot contains no attacks.
- Stores only the player-to-thread mapping in SQLite; it does not store troop inventories.

## Requirements

- Node.js 20+
- A Discord application/bot created in the Discord Developer Portal.
- A private Discord Forum channel.
- A host that can run a persistent Node.js process and retain the SQLite data directory.

## Discord setup

1. Create an application and bot in the Discord Developer Portal.
2. Invite the bot to the server with the `bot` scope and permissions to view the Forum channel, send messages, create public threads, send messages in threads, and manage threads (needed to unarchive its own report threads).
3. Create a private Forum channel and grant access only to the Council/approved roles. Ensure the bot role can access it.
4. Copy the bot token and Forum channel ID into the host environment.

## Run

```sh
npm install
cp .env.example .env
# Fill in .env values; never commit .env
npm start
```

Generate a long random `INGEST_SECRET` (at least 32 characters). The same secret must be configured in Peepeedef. Keep it private.

Health check: `GET /health`

Ingest endpoint: `POST /api/report` with `Authorization: Bearer <INGEST_SECRET>`

Example payload:

```json
{
  "world": "plomion2",
  "playerId": "123456",
  "playerName": "ExamplePlayer",
  "attacks": [
    {
      "id": "command-987",
      "attacker": "Enemy",
      "source": "Enemy village",
      "sourceCoords": "500|500",
      "targetName": "Home village",
      "targetCoords": "507|506",
      "arrival": "12.12.2026, 18:45:32"
    }
  ]
}
```

## Important

The API accepts a **full current snapshot**, not incremental events. Peepeedef must send all currently incoming attacks for that player each time it reports. This allows cancelled attacks to disappear from the Discord summary naturally.

The current repository release 1.7.0 sends directly to a Discord webhook. It does not yet send this snapshot format. The client-side adapter and deployment configuration are the next integration step; do not enable this bot until those are configured.

Do not expose the bot token or ingest secret. Do not commit `.env` or the SQLite database.
