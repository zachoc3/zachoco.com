# Deployment

The site is plain files in `public/`, with no build step, hosted on Cloudflare Workers static assets.

Every push to `main` starts a build in Cloudflare (Workers project `zachoco-com`), which runs
`npx wrangler deploy` with the settings in `wrangler.jsonc`. Pull requests get a test build.

The route in `wrangler.jsonc` serves zachoco.com while its DNS record is proxied (orange cloud) in
Cloudflare. A redirect rule in Cloudflare sends www.zachoco.com to zachoco.com.

## Security headers

Security headers are in `public/_headers`. The Content-Security-Policy only allows scripts, styles,
and fonts served from zachoco.com itself, so **inline `<script>` and `<style>` tags and `style="..."`
attributes are blocked**. Put CSS in `public/assets/css/style.css` and any JavaScript in a separate
`.js` file.

`connect-src` must allow Web3Forms, or the contact form's background request is blocked. If that
happens, `public/assets/js/contact.js` falls back to a normal form post, so messages still arrive, but
check the browser console for CSP errors after changing the policy.
