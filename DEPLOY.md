# Deployment

The site is plain files in `public/`, with no build step. It is moving from AWS to Cloudflare. Until
the move is finished, AWS serves zachoco.com.

## Cloudflare

`wrangler.jsonc` deploys `public/` as Cloudflare Workers static assets (`npx wrangler deploy`).
Security headers are in `public/_headers`. Keep them the same as the CloudFront policy below while
both are in use. Every push to `main` deploys here as well as to AWS.

The route in `wrangler.jsonc` sends zachoco.com to the Worker while its DNS record is proxied (orange
cloud) in Cloudflare. Setting the record to "DNS only" sends visitors back to CloudFront. A redirect
rule in Cloudflare sends www.zachoco.com to zachoco.com.

## Contact form

The form posts to `/api/contact` (`src/worker.mjs`). The Worker limits each address to about 3 tries a
minute, checks the hidden honeypot field, asks Cloudflare Turnstile whether the visitor is a person,
and then emails the message to the owner. It never emails the visitor.

It needs a Turnstile widget (site key in `public/index.html`), Email Sending turned on for zachoco.com,
a verified destination address, and the Worker secrets `TURNSTILE_SECRET` and `CONTACT_TO`. If any is
missing, the form refuses messages. It works only on Cloudflare, not on the AWS copy of the site. Test
with `node --test`.

## AWS

The site is a private S3 bucket (`zachoco`, us-east-1) behind CloudFront (`E13ZSBIKZY30W0`).

Every push to `main` runs `.github/workflows/deploy.yml`, which:

1. Signs in to AWS as `GitHubActionsZachocoDeployRole` using OpenID Connect, so no AWS keys are
   stored in GitHub.
2. Syncs `public/` to the bucket with `--delete`, so the bucket always matches `main`.
   `_headers` is not uploaded. Files outside `public/` are never published.
3. Invalidates the CloudFront cache so changes show up right away.

It can also be run by hand from the **Actions** tab ("Deploy to AWS" → "Run workflow").

## Security headers

CloudFront adds security headers through the response headers policy
`zachoco-security-headers-v1`, which is attached to the distribution. Its
Content-Security-Policy only allows scripts, styles, and fonts served from zachoco.com itself, so
**inline `<script>` and `<style>` tags and `style="..."` attributes are blocked**. Put CSS in
`public/assets/css/style.css` and any JavaScript in a separate `.js` file.

The CloudFront policy lives in AWS, not in this repo. This is the Content-Security-Policy value it should hold
(`connect-src` must allow Web3Forms, or the contact form's background request is blocked):

```
default-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self' https://api.web3forms.com; frame-ancestors 'none'; img-src 'self' data:; object-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://api.web3forms.com; upgrade-insecure-requests; block-all-mixed-content
```

The policy should not send `X-XSS-Protection` (deprecated). If the contact form's background
request is ever blocked, `public/assets/js/contact.js` falls back to a normal form post, so messages still
arrive, but check the browser console for CSP errors after changing the policy.

The distribution's default cache behavior should allow only `GET, HEAD` requests: the site is static.

## IAM role

The role's trust policy must allow this repo's `main` branch:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::655311368493:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:zachoc3/zachoco.com:ref:refs/heads/main"
        }
      }
    }
  ]
}
```

Its permissions need `s3:ListBucket` on `arn:aws:s3:::zachoco`, `s3:GetObject`,
`s3:PutObject` and `s3:DeleteObject` on `arn:aws:s3:::zachoco/*`, and
`cloudfront:CreateInvalidation` on the distribution.
