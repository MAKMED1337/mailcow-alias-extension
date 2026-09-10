# Mailcow Alias Generator

A Chrome & Firefox extension for creating aliases for your signed-in Mailcow mailbox.

[Chromium-based browsers install](https://chrome.google.com/webstore/detail/mailcow-aliases/iodaelineglpblekpapnngdfoohkaedg) 

[Firefox install](https://addons.mozilla.org/en-US/firefox/addon/mailcow-aliases/)

## Usage

Sign in to your Mailcow mailbox in the same browser. In the extension options, enter your HTTPS Mailcow host, then click "Save & Test Mailcow Session" to detect your signed-in mailbox. Leave the alias domain blank to use that mailbox's domain, or enter another allowed alias domain. Your mailbox must have Mailcow's spam-alias permission enabled; no administrator API key is needed.

Create aliases by right-clicking on a web page and selecting "Generate Alias". New aliases are permanent by default. Choose "Default Alias Duration" in the options to set an expiration for aliases created from either the context menu or popup. The address is copied to your clipboard and forwards to the signed-in mailbox. The popup also lets you generate an alias for the current website with an optional description, list your mailbox's spam aliases, and copy or delete them. If your session expires, sign in to Mailcow again.

Mailcow requests run only when you use the extension, with no periodic connection checks. Errors appear in the popup or configuration page; failed context-menu alias creation shows a browser notification.

## Build Requirements

- NodeJS 22.x or later
- pnpm 10.26.0 or later
- A browser that supports Chrome or Firefox extensions

## Build Instructions

1. Clone the repository.
2. Run `pnpm install`.
3. Copy `.env.example` to `.env` and set your Firefox extension ID. Use the existing add-on ID when updating an AMO listing.
4. To build and package, run `pnpm build --zip` for Chrome or `pnpm run build:firefox` for Firefox. Upload `build/firefox-mv2-prod.zip` to Mozilla Add-ons for signing.
5. For Firefox, go to `about:debugging#/runtime/this-firefox`, click "Load Temporary Add-on", and select the `manifest.json` file in the `build/firefox-mv2-xxxx` folder. For Chrome, go to `chrome://extensions/`, click "Load unpacked", and select the `build/chrome-mv3-xxxx` folder.

Firefox requires version 142 or later for built-in data consent on desktop and Android. The `data_collection_permissions` declaration is maintained in `package.json`; rebuild the ZIP after changing it.

Run `pnpm check` for type checking and tests, and `pnpm lint:firefox` after building for Mozilla validation. CI runs these checks before publishing. To enable the optional pre-commit checks, run `pnpm hooks:install` (sets this repository's Git hooks path to `.githooks`).

Settings stay in browser-local storage. Missing settings open initial setup without writing defaults. If reading settings fails, use **Retry loading settings** in the popup or options page; saving is disabled until loading succeeds. Changes saved in another extension view appear automatically.

Mailcow hosts must use HTTPS (URLs containing credentials are rejected). Alias generation works on both HTTP and HTTPS websites. Invalid saved host, domain, or duration settings must be corrected in options; they are not silently replaced. Saving checks both the signed-in account and alias access before persisting changes. Failed saves keep your draft for correction or retry.

Alias responses are validated with Valibot schemas before display; TypeScript alias types are inferred from those schemas. Invalid fields produce a load error instead of partially rendering the list. Mailcow numeric/string permanence flags and expiration timestamps are normalized internally; aliases expire at their timestamp unless marked permanent. Creation dates retain the browser's existing date interpretation.

Creation takes one optional lifetime in hours: omitting it creates a permanent alias. Failed creation and deletion requests report errors; failed deletions leave the alias visible for retry. Creation POSTs are never automatically retried, and a newly created address must be uniquely identified before it is returned.

Both generation entry points use the website hostname as the alias description, excluding the port, path, query, and fragment. The popup appends a trimmed optional note after " - "; blank notes leave the hostname unchanged.
