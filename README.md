# My Bookshelf

A private online library. It opens on the page you last reached, in the colour of that book's cover, with the rest of your books in piles below: each as thick as its page count, with a bookmark where you stopped. Highlight as you read, and your page and highlights save to your own Google Drive.

- **Site:** static files on GitHub Pages. This repository holds code only, with no books or personal data.
- **Storage:** your Google Drive (`My Bookshelf` folder). The site uses the narrow `drive.file` permission, so it can see only the files it created.
- **Reader:** [PDF.js](https://github.com/mozilla/pdf.js) (Mozilla's viewer, Apache 2.0) in `viewer/`, with highlighting, thumbnails, search and zoom.

Setup: see [SETUP.md](SETUP.md).

## Files

| Path | What it is |
|---|---|
| `index.html`, `css/home.css` | The page and its look |
| `js/app.js` | The home page: current page, piles, book panel, add/edit, imports |
| `js/config.js` | Your Google client ID |
| `js/store.js` | Google sign-in, Drive sync, local cache (IndexedDB), merging between devices |
| `js/clock.js` | Counts reading time (pauses when you stop) |
| `js/reader.js` | Opens the PDF.js viewer at the saved page; saves and restores highlights |
| `viewer/` | PDF.js 6.5.438 prebuilt viewer, unchanged |

## Run it locally

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open http://localhost:8765. With no client ID in `js/config.js`, the shelf saves to this browser only.
