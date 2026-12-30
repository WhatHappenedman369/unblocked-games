# Monetisation plan for Break Time Arcade

The site is ready for ads, but **no ads or ad trackers are switched on right now**.
Two reserved spaces will appear only after you add your own publisher details:

- `top` — a wide banner between the hero and the games list.
- `footer` — a wide banner below the "Good to know" section.

The spaces are deliberately kept out of the game window. Ads that cover a game
or interrupt play usually hurt repeat visits, which lowers ad earnings over time.

## Turning on Google AdSense later

1. **Use your own domain name.** Buy a short `.com` or `.games` domain and connect
   it to this site in the Sites panel. AdSense asks you to verify that you own the
   site, and free subdomains are a poor fit for that.
2. **Apply for AdSense** at <https://adsense.google.com>. You need to be 18 or
   older. Approval can take days or weeks, and approval is not guaranteed.
3. **Add the required pages before you apply:**
   - A privacy policy that names Google AdSense, cookies, and personalised ads.
   - A cookie consent banner for visitors in the EU, UK, and Switzerland.
     AdSense requires a Google-certified consent tool for those regions.
   - "About" and "Contact" pages. A short guide page for each game also helps
     with search traffic and makes the site look less thin to a reviewer.
4. **Create two display ad units** in AdSense: one responsive banner for `top`
   and one for `footer`.
5. **Fill in `public/site-config.js`** with your publisher ID and the two ad unit
   IDs, then change `enabled` to `true`:

   ```js
   window.BREAK_TIME_CONFIG = {
     ads: {
       enabled: true,
       provider: "adsense",
       client: "ca-pub-1234567890123456",
       slots: {
         top: "1234567890",
         footer: "0987654321"
       }
     }
   };
   ```

6. **Add `public/ads.txt`** with one line, replacing the ID with your own:

   ```
   google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0
   ```

   It must be reachable at `https://your-domain.com/ads.txt`.
7. **Redeploy and test on the live site.** Check that the ad labels show, the ads
   fit on a phone without pushing the page sideways, and the game window still
   opens normally. Never click your own ads; that can get an account banned.

Only `AdSense` is wired into the code right now. If you pick another network
(for example Ezoic, Mediavine, or a direct sponsor), either send me its ad code
or replace the `setupAds()` function near the end of `public/app.js`.

## What the ad code does

- Reads `window.BREAK_TIME_CONFIG.ads` from `public/site-config.js`.
- Does nothing at all when `enabled` is `false`.
- When enabled, shows each slot that has a unit ID, loads the AdSense script,
  and asks AdSense to fill the slot.
- If `enabled` is `true` but the client ID or unit IDs are missing, the page
  stays ad-free and writes a warning in the browser console.

`site-config.js` is public. Never put passwords, bank details, or private API
keys in it.

## Realistic expectations

Display ads pay per thousand page views (RPM), not per visitor, and the amount
depends on country, device, niche, and season. Game sites often earn only a few
dollars per thousand views, so ads need steady traffic before they matter.
Ad blocking also reduces measured impressions. Do not quit a job over it.

## Other ways to earn (often better when traffic is still small)

- **Direct sponsor slot.** A local shop, tutoring service, or game studio pays a
  flat monthly fee for a "Sponsored by" card above the games. This fits the
  current design and pays the same every month.
- **Tip jar.** A "Buy me a coffee" link in the footer. Easy to add, but few
  visitors tip.
- **Affiliate links.** Recommend a controller, headset, or desk accessory in a
  short "What we play with" page. Only add links that fit the audience and mark
  them as affiliate links.
- **One-time "ad-free" or extra-games purchase.** Needs payment handling and
  probably accounts, so it is a bigger build. Keep this in mind only if traffic
  grows.
- **Sell a game pack.** Bundle a themed set of extra games as a cheap download
  for teachers, parents, or party hosts.

## A note on the "unblocked" label

The site is built as a normal website for quick breaks. It does **not** include a
proxy, VPN, or filter bypass, and it says plainly that some school or work
networks block all games. Keep the public wording as "free browser games for
breaks" rather than "bypass your school filter". The bypass claim is hard to
guarantee, can break trust, and can cause problems with schools and ad providers.

## Simple growth plan

1. Connect a custom domain and publish the production version.
2. Add a Privacy page, About page, and one small guide page per game.
3. Add a share button on each game result and an installable icon (PWA) later.
4. Add privacy-friendly analytics so you can see which games people return to.
5. Apply to an ad network once there is steady traffic, or sell a sponsor slot
   before that.
