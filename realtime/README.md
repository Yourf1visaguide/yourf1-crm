# Real-time server (staff chat)

A small Socket.IO server that runs **next to** Next.js on the same machine. It only rings the
"doorbell" ("new message 123 for you") and tracks who is online. It never sees message text and
never touches the database. Everything else goes through the normal Next.js API.

## How a message travels

```
Browser A ──POST /api/chat/messages──▶ Next.js ──saves──▶ PostgreSQL
                                          │ (after commit)
                                          └─POST 127.0.0.1:3002/emit {ids only}─▶ realtime server
Browser B ◀──"chat:message" {conversationId, messageId}── realtime server
Browser B ──GET /api/chat/with/A──▶ Next.js (access checked) ──▶ the message
```

While the real-time server is unavailable, chat refreshes every ten minutes and catches up when the connection returns.

## Signing in to the socket (ticket)

1. Browser → `POST /api/realtime/ticket` (normal sign-in session checked, account must be active).
2. Next.js returns a ticket signed with `REALTIME_SECRET`: 60 seconds, single use.
3. Browser connects with `?ticket=…`. The server checks origin + signature **before** the
   connection exists, then puts the person in their own room (`user:<id>`) and presence rooms.
4. Every 8 minutes the browser sends a fresh ticket. Signed out / deactivated → no new ticket →
   dropped within 10 minutes (sign-out and deactivation also kick at once).

## Files

| File | What |
|---|---|
| `realtime/server.ts` | The server (public listener 3001, private listener 3002) |
| `lib/realtime/ticket.ts` | Create / verify tickets (shared) |
| `lib/realtime/events.ts` | Event names and payloads (shared) |
| `lib/realtime/presence.ts` | Who may see whom online (shared) |
| `lib/realtime/publish.ts` | Next.js → server ("emit", "kick") |
| `lib/realtime/realtime-provider.tsx` | Browser side: connect, renew, reconnect, events |
| `features/chat/**` | Chat API logic and screens |

## Environment variables

| Name | Where | Value |
|---|---|---|
| `REALTIME_SECRET` | both | Random, 32+ characters. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `REALTIME_ALLOWED_ORIGINS` | server | The CRM address, e.g. `https://crm.example.com` (default: `BETTER_AUTH_URL`) |
| `REALTIME_PUBLIC_URL` | Next.js | Leave empty in production (same domain via nginx). Dev default `http://127.0.0.1:3001` |
| `REALTIME_TRUST_PROXY` | server | `1` on the VPS (behind nginx), so per-IP limits see the real address |
| `REALTIME_PORT` / `REALTIME_INTERNAL_PORT` / `REALTIME_INTERNAL_URL` | optional | Defaults 3001 / 3002 / `http://127.0.0.1:3002` |

## Local development

`npm run dev` starts Next.js and this server together. Only `REALTIME_SECRET` is needed in `.env`.
Without it the server refuses to start and chat simply works without live updates.

## VPS (production)

Run both with a process manager, e.g. PM2:

```
pm2 start npm --name crm -- start
pm2 start npm --name realtime -- run realtime
```

nginx (inside the HTTPS `server { … }` block of the CRM domain). Only `/socket.io/` is forwarded;
port 3002 must never be exposed:

```
location /socket.io/ {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 75s;
}
```

Health check (on the VPS only): `curl http://127.0.0.1:3002/health`.

### Live inbox updates

The inbox uses the existing staff Socket.IO connection. The server signals conversation readers after it saves an incoming message, accepts a reply, records a delivery update, or closes or reopens a conversation. The signal contains the conversation ID and which inbox queries to refresh. Inbox APIs still check permissions when serving data. Delivery receipts refresh the thread. New messages and conversation changes refresh the list, thread, and header. The inbox refreshes again on reconnect.

The list, thread and header have a ten-minute backup refresh. The header also refreshes when the WhatsApp reply window expires. Deployment needs the Next.js and realtime processes restarted together so both use the same event catalogue.

### Notification refresh

Restart Next.js and the realtime server together. New notification writes inside a transaction use `notificationTransaction` from `lib/notifications/notify.ts`. Recipients are collected once and receive `notifications:changed` with an empty payload after commit. Direct writes and read/archive actions also refresh the recipient's tabs. The browser reloads via the authenticated APIs, batches bursts within 250 ms and refreshes on reconnect. The ten-minute safety refresh covers timed badges and missed events.
