# ClipVault

A private library for videos you plan to post, with their titles, descriptions, captions and hashtags. Check a video off when you use it and it moves from **Ready** to **Used**. Everything, including the video files, is stored in the browser on your device (IndexedDB). There is no server or account.

## Run it

```bash
npm install
npm run build
npm run preview
```

`npm run dev` starts a development server. To install it on a phone, host the `dist` folder on any static host with HTTPS. Browsers only allow installing, offline use and protected storage over HTTPS (or on localhost).

Data belongs to the address the app is opened from, so moving to a new address means exporting a backup from the old one and importing it.

## Test it

```bash
npm test
npm run build && npm run e2e
```

## How it is organised

- `src/storage/types.ts`: the storage interface. The app only talks to this. To add cloud sync, write another class with these methods and swap it in `src/storage/index.ts`.
- `src/storage/indexeddb.ts`: the on-device version. Videos are stored in 4 MB pieces.
- `src/state`: the library, videos being added, navigation and messages.
- `src/lib`: hashtags, search, video reading, and backups.
- `src/screens`, `src/components`: the interface.

A `.clipvault` backup is a standard ZIP file. Rename a copy to `.zip` to open it without the app. Import the original, because re-compressed files are not accepted.
