# Contact form

The form posts to `/api/contact` (`src/worker.mjs`). The Worker limits each address to about 3 tries a
minute, checks the hidden honeypot field, asks Cloudflare Turnstile whether the visitor is a person,
and then emails the message to the owner. It never emails the visitor.

It needs a Turnstile widget (site key in `public/index.html`), Email Sending turned on for zachoco.com,
a verified destination address, and the Worker secrets `TURNSTILE_SECRET` and `CONTACT_TO`. If any is
missing, the form refuses messages. It works only on Cloudflare, not on the AWS copy of the site. Test
with `node --test`.
