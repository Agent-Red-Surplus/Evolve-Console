# Evolve Console

An independent, static dashboard project for Evolve game analytics.

## Current status

This is an initial UI preview. The metric values are illustrative sample data, not live game readings. It currently supports importing a local JSON object in the browser.

## Run locally

Open `public/index.html` in a modern browser.

## Deploy with Cloudflare Pages

Connect this repository to Cloudflare Pages with:

- Production branch: `main`
- Framework preset: `None`
- Build command: leave blank
- Build output directory: `public`
- Root directory: `/` (default)

## Data and privacy

- No live game connection is configured.
- The page does not send imported JSON to a server.
- Do not put API keys, passwords, or other secrets in this repository or in browser-side code.
- A private GitHub repository does not make the deployed Pages website private. Add access protection before using personal or sensitive data.

The Evolve game repository is intentionally not modified by this project.
