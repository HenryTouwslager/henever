# Henever

A month calendar you flick through, on an iPhone and on a computer: https://henrytouwslager.github.io/henever/

It is one web page with no server of its own. Entries are kept on each device and, once linked, in your own Google calendar. Nothing personal is in this repository.

## Changing the app

1. Edit the files in `source/`. `app.html` is the whole app, `google-link.gs` is the script that runs in your Google account, `sw.js` makes the app open with no signal.
2. In `source/`, run `npm install` once, then `npm run build`. That writes the finished files into the top folder.
3. Commit to `main`. GitHub Pages serves the new version within a few minutes, and the app picks it up the next time it opens.

A change to `google-link.gs` also has to be pasted into the script project in Google, then Deploy, Manage deployments, Edit, New version. Keep the same deployment, or every device has to be connected again.

## Linking it to Google calendar

In the app: More, Google calendar. The steps are on that page. `source/appsscript.json` holds the matching project settings, which limit the script to calendar events. In the script project, run `allow` to let one device in, or `newKey` to cut every device off.

## Parts by others

- Barlow Condensed, by The Barlow Project Authors, SIL Open Font License 1.1, https://github.com/jpt/barlow
- qrcode-generator, by Kazuhiko Arase, MIT licence, https://github.com/kazuhikoarase/qrcode-generator
