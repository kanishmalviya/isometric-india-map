# Security policy

## Supported versions

Only the latest version on `main`, which is what the live site serves, gets
security fixes.

## Reporting a vulnerability

Do not open a public issue for a security problem.

Use GitHub's [private vulnerability reporting](https://github.com/kanishmalviya/isometric-india-map/security/advisories/new)
on this repository (**Security** tab, then **Report a vulnerability**).

Include:

- The commit or the date you tested the live site.
- The share link, URL or steps that trigger the issue.
- Your browser and device.
- What an attacker gains.

I aim to acknowledge reports within a week.

## Scope

India Quest is a static site with no backend, accounts or stored user data.
The main risk is untrusted text reaching the page. In scope:

- Script execution (XSS) through a crafted share link (`#@…` hash), search
  input, or place and dataset names.
- A crafted link that makes the page fetch or open an attacker-chosen URL.
- A dependency vulnerability that is reachable from the shipped bundle.

Out of scope:

- Anything that requires the victim to paste code into the browser console.
- Denial of service by opening a heavy view on a slow device.
- Settings stored in your own browser's `localStorage`.
- Vulnerabilities in dev-only tooling (Vite dev server, mapshaper) that do not
  ship in `dist/`.
