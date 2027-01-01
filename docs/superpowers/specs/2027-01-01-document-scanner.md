# ScanLantern document scanner for iPhone

One camera button. Point it at something on paper, and the app works out what it is and gives you the right result. Everything is worked out on the phone. There is no ScanLantern account and no server of ours.

## Launch version (this build)

- **Documents:** scan pages with the camera or pick photos. The app finds the edges, straightens the page and cleans it up. You get a PDF with text you can search.
- **IDs and passports:** front and back on one page. Numbers can be blacked out.
- **QR codes and barcodes:** shows what the code holds and where a link really goes before you open it.
- **Receipts:** reads the shop, date, total and currency. Each can be corrected. The receipts list adds them up by month, keeps currencies apart, and shares a spreadsheet (CSV).
- **Business cards:** reads the name, job, company, phone, email, website and address, then opens Apple's own contact form filled in. A QR code that holds a contact works the same way.
- **PDFs from Files:** open one, locked or not, up to 100 pages. Each page becomes a picture with fresh searchable text, so a black box truly removes what's under it. Pages from any scan can be added to another.
- **Translation:** the page's text, on the phone, with Apple's translator (iOS 18 and later).
- **Word export:** the text in paragraphs, one Word page for each scanned page. Pictures and tables stay in the PDF.
- **iCloud sync**, off until the person turns it on: the same scans on all their iPhones.
- **Every scan** can be named, searched, signed, shared, and sent with a password.
- **Face ID lock** for the app.

- **Recently deleted:** scans and pages can come back for 30 days, on every synced iPhone.
- **Interrupted scans:** new pages are written down (`intake.ts`) before they're read, and the next start finishes them. A page that can't be read stays as a picture.
- **Names:** a name the app chose never uses blacked-out words. When a typed name has one, the share screen says so.

## Later

1. Whiteboards and book pages.
2. Pro: $19.99 a year or $39.99 once. It needs the App Store account first, so this build sells nothing.

## Rules

- A blacked-out area is burned into the picture that gets shared, and its words are left out of the PDF's text and out of search. The untouched original stays only inside the app, so a mark can be removed again.
- Scans stay on the phone unless the person turns on iCloud sync. Then copies go to their own iCloud, including the original under any black boxes, and the switch says so. Apart from that, the one network request is "Check where it goes" on a link, and it only runs when tapped.
- Scan files are encrypted by iOS while the phone is locked.
- No watermark, no tracking and no ads.

## How it is built

- `mobile/` holds the app: Expo, TypeScript and Expo Router. It has its own `package.json`, so the website's build never installs it.
- `mobile/modules/scan-kit` is our small Swift module on Apple's own tools: VisionKit (camera), Vision (text, codes, page edges), Core Image (clean-up) and Core Graphics (PDF, password).
- Scans are listed in SQLite. Page pictures are files in the app's own folder.
- `src/lib/sync.ts` holds the sync rules, and `CloudFolder.swift` the iCloud folder. It has one small file per scan, `<id>~<changed at>.json`, or `.gone` after a delete, plus the pictures. Files never change once written. Each part of a scan keeps its newest edit (`versions.ts`), so a new name on one phone and a new total on another are both kept. When one page is edited on two phones, the version with more black boxes stays, then the newest, and the other goes to Recently deleted. Pictures arrive before the scan shows up, and a missing file never counts as a delete.
- App ID: `com.scanlantern.app`. App Store name: ScanLantern: PDF & ID Scanner.

## Before sync works on real phones

The Apple Developer account needs the iCloud container `iCloud.com.scanlantern.app` on the app's ID, with iCloud Documents turned on. Then test with two iPhones on one Apple Account: add, edit on both while offline, delete, and sign out of iCloud. Without the container, the switch says iCloud isn't available and nothing else changes.

## Working on it

```bash
cd mobile && npm install
```

```bash
npm test && npm run typecheck
```

`npm run web` shows the screens in a browser with made-up pages. The camera, text reading and PDF parts only run on an iPhone or a Mac's simulator. `.github/workflows/iphone-app.yml` builds the app on a Mac after each push that changes `mobile/`.
