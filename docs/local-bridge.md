# Live inverter readings (bridge on Fly.io)

DessMonitor only updates about every 5 minutes. The Eybond Wi-Fi logger can instead be pointed at a small bridge that reads the inverter every few seconds (read-only) and pushes readings to the app.

```
inverter --RS232--> Eybond logger --Wi-Fi/TCP 8899--> bridge (Fly.io) --HTTPS stream--> phone (only while Live is open)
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

## Backup and restore (do this before touching the logger)
The existing setup (logger -> DessMonitor, Photon collection, automations) must keep working. The bridge is an add-on and is only tried in a short, watched test.

**Before the test (backup)**
1. Screenshot DessMonitor/SmartESS live values with the time, and the app's Settings > Inverter page (current power-source mode and charge settings).
2. Set the dashboard to Manual (or pause scenarios) for the test window so no automation writes through the cloud while the relay is unproven.
3. Note the logger's SN/PN and its Wi-Fi name; keep the SmartESS app logged in on a phone (it can re-provision the logger over Bluetooth/Wi-Fi).
4. Test in daytime, at home, for about 15 minutes, with a phone ready. No automation-critical moment (no outage-sensitive loads planned).

**Pass / abort rules**
- Pass: within 5 minutes of the redirect DessMonitor still shows live, changing values AND the bridge logs show frames in both directions.
- Abort immediately on any doubt: DessMonitor stops updating, the logger LEDs change from all green, or the bridge logs show nothing.

**Restore ladder (stop at the first step that works)**
1. Unplug the logger for 10 seconds and plug it back in. The redirect is reported to be temporary, so it should return to the vendor cloud.
2. Switch the bridge off from the "Bridge logs"/deploy workflows (scale to zero) and power-cycle the logger again.
3. Re-provision the logger with the SmartESS app (Wi-Fi/Bluetooth setup), as done at install.
4. Last resort: contact the installer; the inverter itself is never touched and keeps running on its own settings throughout.

The inverter keeps charging, discharging and switching sources by itself whatever happens to monitoring; the bridge never writes settings.

## Modes
- `BRIDGE_MODE=relay` (default, safe first step): the logger's traffic is forwarded unchanged to the vendor cloud (`UPSTREAM`, default `vip1.eybond.com:502`, unverified for this logger) and back, so DessMonitor, SmartESS and cloud-driven automations keep working. Frames are only logged. Read them with the "Bridge logs" workflow.
- `BRIDGE_MODE=active`: the bridge answers the logger itself and queries the inverter every few seconds. This bypasses the cloud, so DessMonitor goes dark. Only for testing.

Undo: the redirect is reported to be temporary, so unplugging and replugging the logger should return it to the vendor cloud (unconfirmed for this model).

## Safety
The bridge only builds `QPI`, `QMOD` and `QPIGS` queries (`bridge/pi30.mjs`); it cannot send settings.

## Live view (on demand, nothing stored)

The app's Home has a **Live** button (home Wi-Fi only). Tapping it asks `POST /api/live/ticket` for a two-minute signed pass, sends the logger redirect
(UDP 58899) from the phone, and opens `https://photon-inverter-bridge.fly.dev/live?ticket=...` (Server-Sent Events). While at least one viewer is
connected the relay sends read-only H-commands (HOP, HGRID, HBAT, HPV, plus HGEN/HSTS every tenth round) about every 2 s, only when the vendor cloud
has no unanswered request and has been quiet for 1.5 s, and streams each reading to the viewers. Readings are never written to a database.
Leaving the screen, backgrounding the app or tapping Stop live closes the stream; 30 s after the last viewer leaves the bridge releases the logger,
which returns to DessMonitor by itself. With nobody watching the relay is a plain pass-through (SmartESS and cloud automations unaffected).
Restore ladder is unchanged. Env: `LIVE_BRIDGE_URL`, `LIVE_BRIDGE_ADDRESS` (Vercel, optional), `IDLE_HANGUP_MS`, `LIVE_PORT` (bridge).
