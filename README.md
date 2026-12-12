# Mailcow Alias Generator

A Chrome & Firefox extension for creating aliases for your signed-in Mailcow mailbox.

[Chromium-based browsers install](https://chrome.google.com/webstore/detail/mailcow-aliases/iodaelineglpblekpapnngdfoohkaedg) 

[Firefox install](https://addons.mozilla.org/en-US/firefox/addon/mailcow-aliases/)

## Usage

Sign in to your Mailcow mailbox in the same browser. In the extension options, enter your HTTPS Mailcow host, then click "Save & Test Mailcow Session" to detect your signed-in mailbox. Leave the alias domain blank to use that mailbox's domain, or enter another allowed alias domain. Your mailbox must have Mailcow's spam-alias permission enabled; no administrator API key is needed.

Create aliases on HTTP or HTTPS websites by right-clicking and selecting "Generate Alias". Right-click an email or text field to fill it directly. The extension also copies the address so you can paste it if the field changes or cannot be filled. It never submits the form. New aliases are permanent by default. Choose "Default Alias Duration" in the options to set an expiration for aliases created from either the context menu or popup. The address is copied to your clipboard and forwards to the signed-in mailbox.

On a registration form, right-click the email field and choose **Generate Alias and Fill Name** to share your mailbox display name with the site. The extension fills empty, visible first and last name fields in that form. It treats the first word as the given name and the rest as the family name, or accepts "Family, Given". Review the result before submitting. Use **Generate Alias** to keep your name private.

The popup lets you generate an alias for the current website, list your mailbox's spam aliases, and copy or delete them. Alias descriptions use the website hostname; add an optional note in the popup to help identify an alias later.

If copying fails, the alias has still been created. Open the popup and copy it from the alias list instead of generating another one. If your session expires, sign in to Mailcow again.

Settings are saved locally in your browser and preserved when the extension updates. Correct invalid settings in options; failed saves keep your edits for retry. If settings cannot be loaded, select **Retry loading settings** in the popup or options page.

Mailcow requests run only when you use the extension, with no periodic connection checks. Errors appear in the popup or configuration page; failed context-menu alias creation or copying shows a browser notification.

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

See [Contributing](CONTRIBUTING.md) for the full CI checks, Git hook setup, and pull request guidelines.
