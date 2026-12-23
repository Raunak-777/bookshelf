# My Bookshelf

A private online library. It opens on the page you last reached, in the colour of that book's cover, with the rest of your books in piles below: each as thick as its page count, with a bookmark where you stopped. Highlight as you read, and your page and highlights save to your own Google Drive.

- **Site:** static files on GitHub Pages. This repository holds code only, with no books or personal data.
- **Storage:** your Google Drive (`My Bookshelf` folder). The site uses the narrow `drive.file` permission, so it can see only the files it created.
- **Reader:** [PDF.js](https://github.com/mozilla/pdf.js) (Mozilla's viewer, Apache 2.0) in `viewer/`, with the site's own controls on top: contents, find, paper colour, highlights with notes (select words, then press a colour in the top bar or a key from 1 to 5). On a phone the page margins are trimmed and the bars hide while you scroll.

Setup: see [SETUP.md](SETUP.md).

## Files

| Path | What it is |
|---|---|
| `index.html`, `css/home.css` | The page and its look |
| `css/reader.css` | The look of the PDF viewer inside the reader |
| `js/app.js` | The home page: current page, piles, book panel, add/edit, imports, books kept on this device |
| `js/config.js` | Your Google client ID |
| `js/store.js` | Google sign-in, Drive sync, local cache (IndexedDB), merging between devices, opening books in parts |
| `js/marks.js` | Highlights: joining two devices' lists, reading their words, exporting |
| `js/notebook.js` | The highlights page |
| `js/search.js`, `js/pages.js` | Search inside books; page pictures and text from PDFs |
| `js/record.js` | Reading history, week by week |
| `js/clock.js` | Counts reading time (pauses when you stop) |
| `js/reader.js` | Opens the PDF.js viewer at the saved page; chapters, paper, find, highlights and notes, keeping your place while you look something up |
| `sw.js`, `manifest.webmanifest` | Opening without a connection; installing as an app |
| `viewer/` | PDF.js 6.5.438 prebuilt viewer, unchanged |

## Run it locally

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open http://localhost:8765. With no client ID in `js/config.js`, the shelf saves to this browser only.

## Rules the code keeps

- A highlight is removed only when someone presses Remove (or Delete on an open one). The reader never removes one because it can't find it.
- Looking something up never moves your place. It moves after you've read three pages there, or choose "Keep my place here".
- A highlight that doesn't fit a replaced PDF is marked `lost`, not deleted.
- Deleted books are kept on that device for 30 days (Menu, Deleted books).

## When you change something

Every `?v=` number in `index.html`, `privacy.html`, `css/` and `js/` must be the same: bump them all together. Two different numbers would load `store.js` twice, each with its own copy of the shelf.

```bash
sed -i '' 's/?v=9/?v=10/g' index.html privacy.html js/*.js
```

If you replace `viewer/`, change `VIEWER` in `sw.js` too.
