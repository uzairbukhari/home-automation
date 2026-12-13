# Live inverter readings (bridge on Fly.io)

DessMonitor only updates about every 5 minutes. The Eybond Wi-Fi logger can instead be pointed at a small bridge that reads the inverter every few seconds (read-only) and pushes readings to the app.

```
inverter --RS232--> Eybond logger --Wi-Fi/TCP 8899--> bridge (Fly.io) --HTTPS--> /api/live/push --> Turso (1 row)
```

**Status: first version, unverified against the real logger.** The Eybond frame layout in `bridge/eybond.mjs` is reconstructed from public notes. The first connection is meant to confirm it: deploy with `BRIDGE_DEBUG=1` and read the hex in `fly logs`.

## One-time setup
1. Fly.io: sign up, add a card, create an organization token.
2. GitHub repo secrets: `FLY_API_TOKEN` (the token) and `LIVE_PUSH_SECRET` (any long random string).
3. Vercel env var `LIVE_PUSH_SECRET` with the same value, then redeploy.
4. GitHub repo variable `FLY_BRIDGE_ENABLED=true`, then run the "Deploy inverter bridge" workflow (or push to `bridge/`). It creates the app, a dedicated IPv4 (about $2/month), sets the secret and deploys. The log prints the IP.
5. Optional hardening: set `ALLOWED_IPS` in `bridge/fly.toml` to your home's public IP.

## Pointing the logger at the bridge (from home Wi-Fi, same network as the logger)
Send one UDP packet to the logger on port 58899: `set>server=<FLY_IPV4>:8899;` (a UDP tool app on a phone works; the Photon app will get a button). The logger then connects to the bridge within about a minute.
**Before doing this, note the logger's current server** so it can be restored by sending `set>server=<old-address>:<port>;`. While redirected, DessMonitor/SmartESS stops receiving data.

## Modes
- `BRIDGE_MODE=relay` (default, safe first step): the logger's traffic is forwarded unchanged to the vendor cloud (`UPSTREAM`, default `vip1.eybond.com:502`, unverified for this logger) and back, so DessMonitor, SmartESS and cloud-driven automations keep working. Frames are only logged. Read them with the "Bridge logs" workflow.
- `BRIDGE_MODE=active`: the bridge answers the logger itself and queries the inverter every few seconds. This bypasses the cloud, so DessMonitor goes dark. Only for testing.

Undo: the redirect is reported to be temporary, so unplugging and replugging the logger should return it to the vendor cloud (unconfirmed for this model).

## Safety
The bridge only builds `QPI`, `QMOD` and `QPIGS` queries (`bridge/pi30.mjs`); it cannot send settings.
