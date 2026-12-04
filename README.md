# JUST DOOR · Website preview

This repository contains the built V15 website preview and the small tools required to publish it with GitHub Pages.

- `site/`: the browser-ready website, styles, scripts, images and videos. The original 52 media assets are preserved alongside 8 approved V15 derivatives.
- `deploy-media/`: two byte-exact parts of the company video and their integrity manifest.
- `scripts/restore-media.mjs`: an offline, dependency-free restore step.
- `release.json`: the website version, deployment path and source revision.

The deployment workflow restores the complete company video, then publishes only `site/`. It never downloads development source. To restore the video locally, run `node scripts/restore-media.mjs` with Node.js 24.

The site is a design preview. The inquiry form currently prepares a local draft; it does not send email.
