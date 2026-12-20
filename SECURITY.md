# Security policy

## Supported versions

Only the latest version on the `main` branch (and the image `ghcr.io/axel-duval/popote:latest`) receives security fixes.

## Reporting a vulnerability

**Do not open a public issue** for a security vulnerability.

Use GitHub's private reporting: the [Security](https://github.com/Axel-Duval/popote/security) tab of the repository, then "Report a vulnerability".

Please include:

- a description of the vulnerability and its impact;
- steps to reproduce it (version or commit, configuration, requests);
- a suggested fix, if you have one.

You will get an acknowledgment within a week. Popote is maintained in its author's spare time: the time to fix depends on severity, but serious vulnerabilities are handled first. Once the fix is released you may disclose the vulnerability publicly, and you will be credited if you wish.

## Scope

In scope: sign-in through OpenID Connect and sessions, access control between accounts, share links, recipe import from a web address (protection against local network access), handling of the AI API key (environment variable only), and the Docker image.

Deployment reminders: serve the application over HTTPS behind a reverse proxy, with an https `PUBLIC_URL`, as soon as it is reachable from outside the machine. Never publish the AI API key, the OIDC client secret or the `popote.db` database.
