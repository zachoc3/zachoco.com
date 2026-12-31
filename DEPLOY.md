# Deployment

The site is plain files in `public/`, with no build step, hosted on Cloudflare Workers static assets.
A small Worker, `src/worker.mjs`, handles the contact form. See `src/README.md`.

Every push to `main` starts a build in Cloudflare (Workers project `zachoco-com`), which runs
`npx wrangler deploy` with the settings in `wrangler.jsonc`. Pull requests get a test build.

The route in `wrangler.jsonc` serves zachoco.com while its DNS record is proxied (orange cloud) in
Cloudflare. A redirect rule in Cloudflare sends www.zachoco.com to zachoco.com.

## Security headers

Security headers are in `public/_headers`. The Content-Security-Policy only allows styles and fonts
served from zachoco.com itself, and scripts from there and from Cloudflare Turnstile, the contact
form's spam check. **Inline `<script>` and `<style>` tags and `style="..."` attributes are blocked.**
Put CSS in `public/assets/css/style.css` and any JavaScript in a separate `.js` file.

After changing the policy, check the browser console for CSP errors and send a test message through
the contact form.
