# ScanLantern document scanner for iPhone

One camera button. Point it at something on paper, and the app works out what it is and gives you the right result. Everything happens on the phone. There is no account and no server.

## Launch version (this build)

- **Documents:** scan pages with the camera or pick photos. The app finds the edges, straightens the page and cleans it up. You get a PDF with text you can search.
- **IDs and passports:** front and back on one page. Numbers can be blacked out.
- **QR codes and barcodes:** shows what the code holds and where a link really goes before you open it.
- **Every scan** can be named, searched, signed, shared, and sent with a password.
- **Face ID lock** for the app.

## Later

1. Receipts (shop, date, total, export) and business cards (new contact).
2. Whiteboards, book pages and translation.
3. Pro: $19.99 a year or $39.99 once. It needs the App Store account first, so this build sells nothing.

## Rules

- A blacked-out area is burned into the picture that gets shared, and its words are left out of the PDF's text and out of search. The untouched original stays only inside the app, so a mark can be removed again.
- Scans stay on the phone. The one network request is "Check where it goes" on a link, and it only runs when tapped.
- Scan files are encrypted by iOS while the phone is locked.
- No watermark, no tracking and no ads.

## How it is built

- `mobile/` holds the app: Expo, TypeScript and Expo Router. It has its own `package.json`, so the website's build never installs it.
- `mobile/modules/scan-kit` is our small Swift module on Apple's own tools: VisionKit (camera), Vision (text, codes, page edges), Core Image (clean-up) and Core Graphics (PDF, password).
- Scans are listed in SQLite. Page pictures are files in the app's own folder.
- App ID: `com.scanlantern.app`. App Store name: ScanLantern: PDF & ID Scanner.

## Working on it

```bash
cd mobile && npm install
```

```bash
npm test && npm run typecheck
```

`npm run web` shows the screens in a browser with made-up pages. The camera, text reading and PDF parts only run on an iPhone or a Mac's simulator. `.github/workflows/iphone-app.yml` builds the app on a Mac after each push that changes `mobile/`.
