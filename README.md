# Restaurant Manager

A restaurant system that runs on one computer inside the restaurant. Phones and tablets on the same Wi-Fi connect to it in a browser.

| Screen | URL | Who uses it |
|---|---|---|
| Admin panel | `/admin` | Owner / manager |
| Waiter app | `/waiter` | Waiters (phone or tablet) |
| Kitchen display | `/kitchen` | Kitchen / bar screen |
| Customer menu | `/m/<table-code>` | Customers, opened by scanning the table QR code |

## Run it

Requires Node.js 22.13 or newer (it uses the built-in `node:sqlite`, so there is no database server to install).

```bash
npm install
npm start
```

The console prints the address other devices should use, for example `http://192.168.1.10:3000`.
Give this computer a **fixed IP address** in your router, otherwise the printed QR codes stop working when its IP changes.
You can also set the address manually in *Admin → Settings → Public address*.

### Demo logins (created on first start)

Each demo account must choose its own password at its first login before it can use anything. The same happens when an admin creates a user or resets someone's password in Admin → Users. Passwords need at least 6 characters.
After 5 wrong passwords for one account from the same device (or 20 wrong passwords from one device in total), that device has to wait 15 minutes.
A login ends after 7 days without use, so screens used every day stay logged in. For a lost or stolen phone, use **Log out devices** next to the user in Admin → Users. Changing a password also logs that user out everywhere else.

| Role | Username | Password |
|---|---|---|
| Admin | `admin` | `admin123` |
| Waiter | `waiter` | `waiter123` |
| Kitchen | `kitchen` | `kitchen123` |

To start again from scratch, stop the server and delete the `data/` folder (it holds the database and uploaded images).

## Customer notifications (web push)

When customers open the QR menu, they are asked once: *"Get our offers and news as notifications?"* Customers who say yes receive your messages even when their browser is closed. Tapping a notification opens the menu in browse-only mode, so ordering and calling the waiter are not possible from home.

Write the messages in **Admin → Notifications**. Each message has an English and/or Arabic text and a time, and goes out once every day at that time. For example, add a 09:00 breakfast message and a 13:30 lunch deal. Customers get the language they used on the menu. Use **Send now** for a one-off announcement. If the server was off at the scheduled time, the message is still sent when it comes back, as long as it is less than an hour late; otherwise it is skipped for that day.

**Requirements:**
- **The menu must be opened over `https://`.** Browsers refuse notifications on plain `http://192.168.x.x` addresses. The simplest setup is a free [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) from this computer to a domain you own (for example `https://menu.myrestaurant.com` → `http://localhost:3000`). Then set that address in *Admin → Settings → Public address* and reprint the QR codes.
- The computer needs internet access to deliver the messages (through Google, Mozilla, Apple or Microsoft, depending on the customer's phone).
- **iPhone:** notifications only work after the customer adds the menu to the home screen (Share → Add to Home Screen, iOS 16.4 or newer). Android phones work directly in Chrome.
- With a tunnel, the staff screens can also be reached from the internet. Use strong passwords; the login limit and forced password change help here.

## Start automatically with Windows

On the restaurant computer, open PowerShell **as Administrator** in this folder and run:

```
powershell -ExecutionPolicy Bypass -File scripts\install-autostart.ps1
```

The server then runs in the background, with no window to close by mistake. It starts when Windows starts, even before anyone logs in, and restarts by itself within seconds if it crashes. The script also adds a firewall rule so phones can reach it. The Wi-Fi network must be set to *Private* in Windows network settings.
Output is written to `logs\server.log`. Don't also run `npm start` while the service is installed, because both would use the same port.
To remove it: `powershell -ExecutionPolicy Bypass -File scripts\uninstall-autostart.ps1` (as Administrator).
Tip: in the BIOS, set "Restore on AC power loss" to *On* so the computer turns itself back on after a power cut.

## Backups

The server saves a copy of the database to `backups/` when it starts and then once a day while it runs. It keeps the newest 30 copies and deletes older ones. Uploaded images are copied to `backups/uploads/`.
Run `npm run backup` to make one right away, for example before an update.

**Optional second copy (USB drive or cloud folder):** create a file named `.env` next to `server.js` containing:

```
BACKUP_COPY_DIR=E:\restaurant-backups
```

Every backup is then also copied there (it also keeps 30). If the drive is not plugged in, that copy is skipped and the local backup still runs. A OneDrive or Google Drive folder works too.

**To restore:** stop the server, delete `data/restaurant.db`, `data/restaurant.db-wal` and `data/restaurant.db-shm`, copy the backup you want to `data/restaurant.db`, then start the server again. To restore images, copy `backups/uploads/` back to `data/uploads/`.

## How the flow works

```
 Table: Free ──(waiter seats guests)──▶ Occupied ──(bill paid)──▶ Needs cleaning ──(waiter: "it's clean")──▶ Free
 Item:  Sent ──(kitchen: start)──▶ Preparing ──(kitchen: ready)──▶ Ready ──(waiter: served)──▶ Served
```

1. **Waiter** taps a free table, enters the number of guests, picks a category, taps products (adds notes such as "no onions"), then taps **Send to kitchen**. More rounds can be added later.
2. **Kitchen** sees a ticket per round. Drinks categories can be sent to the **Bar** instead, and each screen can filter Kitchen or Bar. Tap *Start cooking*, then *Ready*. Tapping a single item changes only that item.
3. **Waiter** gets a sound and vibration alert when food is ready, then marks it **Served**.
4. **Customer** scans the QR code to see the menu, the live status of their order, and buttons for **Call waiter** and **Bill**. Waiters get these as alerts.
5. **Bill & close**: apply a discount, choose cash, card or other, and the table goes to **Needs cleaning**. When the waiter confirms it is clean, the table becomes free again.

## Arabic / English

Every screen has a language button (🌐 العربية / English). In Arabic the layout switches to right-to-left.

- **Each device remembers its own choice.** The kitchen screen can stay in Arabic while a waiter's phone is in English.
- **Default language**: set it in *Admin → Settings*. Customers whose phone is set to Arabic get Arabic automatically.
- **Menu content**: categories and products have an English name and description plus an optional Arabic one. The restaurant name, tagline and welcome message work the same way. Empty Arabic fields fall back to English.
- **Orders** store both names when they are sent, so the kitchen and receipts show the item in the screen's language.
- **Error messages from the server** come back in the language of the screen.
- **Printed QR sheets** show both languages.

## Themes (Christmas, Halloween, Nawroz, Eid…)

The **Themes** page in admin lists every theme with a preview. A theme has:
- main, greeting, page and card colours
- light or dark mode
- a decoration: snow, bats and pumpkins, spring flowers, moons and lanterns, confetti, hearts, or your own emojis
- a greeting banner in English and Arabic
- an optional header picture
- optional dates

How themes switch:
- **Make default** picks the theme used on ordinary days.
- With **Switch automatically on holiday dates** on, a theme whose dates include today replaces the default, then the default comes back. Tick **Repeat every year** for fixed holidays.
- Christmas (Dec 15 – Jan 2), Halloween (Oct 25–31) and Nawroz (Mar 18–24) come with dates already set.
- **Eid** follows the lunar calendar, so set its dates each year, or make it the default by hand.
- **Add theme** or **Duplicate** creates your own themes, for example Ramadan, the restaurant's birthday or national days.

Where themes show:
- Colours apply to every screen.
- The greeting, header picture and falling decorations appear only on the customer menu, so the kitchen and waiters aren't distracted.
- Open screens switch theme by themselves when the date changes.

## AI product photos (Nano Banana)

When adding or editing a product, tap **📷 Take photo** (it opens the phone camera) or **Choose image**. If AI photos are set up, Google's Nano Banana turns the photo into a clean menu photo. You then pick **Use AI photo**, **Keep original** or **Try again**. The **✨ Improve with AI** button also works on photos you already have.

Setup:
1. Create an API key at [aistudio.google.com](https://aistudio.google.com/apikey). Image generation needs billing enabled on your Google AI account.
2. Paste the key in **Admin → Settings → AI product photos**. Alternatively, start the server with the `GEMINI_API_KEY` environment variable set, which keeps the key out of the database.
3. Optionally pick the model:
   - **Nano Banana 2.1** is the default.
   - **2 Lite** is the cheapest and fastest.
   - **Pro** gives the best quality.
4. Optionally describe a house style, such as "dark wooden table, warm light", so every photo looks consistent.

How the key and photos are handled:
- The server makes the call to Google, so the key is never sent to any browser.
- The original photo is always kept, and nothing changes until you choose.
- Check that the AI version still shows your real dish before using it.

## Features beyond the original brief

- **Bar / kitchen stations** so drinks are not sent to the cooks.
- **Out of stock (86) switch** on the kitchen screen. The item disappears from the menu right away.
- **Customer requests** from the QR menu (call waiter, ask for the bill).
- **Live order status** on the customer's phone.
- **Move table** when guests change seats, and **cancel table** when it was opened by mistake.
- **Cancellation rules**: waiters can cancel an item only before the kitchen starts it. After that, only an admin can.
- **Discounts, tax/service %, payment method, printable receipt.**
- **Dashboard**: revenue, average bill, best sellers, sales per waiter, sales per payment method and per hour, cancelled items, and live table status.
- **Order history** with receipt reprint.
- **Theme**: name, logo, brand colour, light or dark mode, currency, and welcome text. Changes reach every screen live.
- QR codes for each table, a printable sheet of all of them, and the ability to replace a table's QR code.

## Project layout

```
server.js            Express + Socket.IO entry point
src/db.js            SQLite schema + demo seed data
src/routes/*.js      API: auth, public (customer), waiter, kitchen, admin
src/realtime.js      live updates between screens
src/backup.js        daily backups (+ optional USB copy)
src/money.js         amounts are stored as integer cents; the API uses normal amounts
src/push.js          customer notifications: subscriptions + daily scheduled messages
public/sw.js         service worker that shows notifications on the customer phone
public/*.html, js/   the four screens (plain HTML/JS, no build step)
data/                database + uploaded images (created at runtime)
backups/             daily database backups (created at runtime)
```
