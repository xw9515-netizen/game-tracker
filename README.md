# Game tracker

Start it with `node server.js`, then open http://localhost:4321.

## Where the data comes from
- **Coming soon, on sale, prices, covers:** the Steam store (US prices). No key needed.
- **Game Pass:** the public list behind Microsoft's own Game Pass pages. No key needed.
- **PS Plus:** the game list on playstation.com. No key needed.
- **My list:** saved on this computer in `data/library.json`.

The Steam store and Game Pass feeds are not officially documented for outside use, so they can change without notice. If one stops working, the page names it and keeps showing the rest.

- **Game pages:** descriptions, trailers and screenshots come from Steam, or from Microsoft for games only found on Game Pass.
- **Logos** (`public/logos.svg`): Simple Icons, plus the Switch 2 logo from Wikimedia Commons. All white, sized to look equal. Services are text chips on the cover.
- **Home page rows**, one question each: Your next releases (what you saved or gave hype to), Out this week, Most hyped, Trending now (new releases people are watching and looking up, from IGDB, and the games that climbed Steam's weekly most played and best seller charts), New and well reviewed (Steam's review shares, else IGDB's critics; its page has a time range, remembered in the browser), Recommended for you (the games IGDB calls similar to the ones you saved; needs the search catalog, `node build-catalog.js`), On sale, and New on Game Pass.
- **My page:** your saved and hidden games, and a shelf with your consoles and subscriptions, saved in `data/setup.json`.
- **Hype:** hold the cover of a game that is not out yet, then tap or hold for more, up to 10 per person. Counts start from IGDB's followers. Games are ranked only against others out the same week, and by genre on their own page. Without an account, what you give stays in your browser; signed in, it joins the shared total (needs the current `firestore.rules`).
- **Options menu (the three dots on a game):** save it, hide it, or open its page in the stores that sell it. Hidden games are left out of every list and kept under Hidden in My page.
- **Preferences**, a panel opened from My page, also holds your preferred platform, titles, dates, and whether news and platforms show as stickers, text or not at all.
- **Cases:** drawn in 3D in the browser (`public/boxes.js`, `shelf.js`; sticker paper in `skins.js`, Game Pass and PS Plus logos in `services.js`), with three.js from jsDelivr. Final designs: http://localhost:4321/cases
- **Age ratings:** ESRB ratings from IGDB, for the games that have one.
- **Game page colours:** read from the cover in the browser (`public/color.js`)

## Connect your Steam library
1. Get a key at https://steamcommunity.com/dev/apikey (any domain name works, for example `localhost`).
2. Find your 17-digit SteamID on your Steam account details page.
3. In Steam, open Privacy Settings and set Game details to Public.
4. Copy `.env.example` to `.env`, fill in both lines, and restart the server.

Keep the key private. `.env` is never sent to the browser.

## Connect PlayStation and Switch games (IGDB)
1. Sign in at https://dev.twitch.tv/console (two-factor sign-in must be on).
2. Register an application: OAuth Redirect URL `http://localhost`, Client Type **Confidential**.
3. Open it, press **New Secret**, and put the Client ID and Client Secret in `.env`.
4. Restart the server.

IGDB is free for personal use. For a commercial site they ask you to contact partner@igdb.com and show a visible credit.

## Public copy on GitHub Pages
GitHub Pages cannot run a server, so `build-pages.js` makes a copy that works without one:
1. Start the site with `node server.js`.
2. Run `node build-pages.js`. It writes a snapshot of the game lists to `dist/`.
3. Push `dist/` to the `gh-pages` branch.

The lists only change when you do this again. On the public copy, each visitor's saved games and setup stay in their own browser, unless they sign in. Your keys, saved games and Steam library are never included.

## Google sign-in
Optional, and off until `public/firebase-config.js` is filled in. Saved games and setup are always kept in the browser (or by the local server) first. Signed in, they are also synced to a private record in Firebase that only that Google account can open.
1. In the [Firebase console](https://console.firebase.google.com), create a project and add a web app.
2. Authentication: turn on Google, and add `localhost` and your GitHub Pages address (`<name>.github.io`) to the authorized domains.
3. Firestore Database: create it in production mode, then publish the rules in `firestore.rules`.
4. Copy the web app's `firebaseConfig` block and run `node connect-firebase.js`.

## Logos
Platform and subscription names and logos belong to their owners. The PS Plus drawing is based on ["PlayStationPlus (No Trademark)"](https://commons.wikimedia.org/wiki/File:PlayStationPlus_(No_Trademark).svg) from Wikimedia Commons, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), made flat and white.
