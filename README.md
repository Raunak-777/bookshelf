# My Bookshelf

A private place to read your own PDFs, in the browser. It opens on the page you left, remembers what you marked, and keeps everything in your own Google Drive.

![The home page: the page you're on, with your other books along the bottom](docs/home.jpg)

- **Opens where you stopped,** to the exact spot on the page, in the colours of that book's cover.
- **Highlighting that stays out of the way.** Select words and five colours light up in the top bar. Press one, or a key from 1 to 5. Add a note by clicking a highlight.
- **Every highlight in one place,** searchable, and ready to copy or save.
- **Search inside your books,** not just their titles.
- **See what's left.** Your books stand in piles, each as thick as its page count.
- **Your reading, week by week:** the days you read and the time you spent, with no goals or badges.
- **Works offline,** and on a phone. Big books open quickly, because only the pages you need are fetched.

![Choosing a highlight colour while reading](docs/reader.jpg)

![Books in piles, and the reading record](docs/piles.jpg)

<p><img src="docs/phone-home.jpg" width="280" alt="The home page on a phone"> <img src="docs/phone-reader.jpg" width="280" alt="Highlighting on a phone"></p>

The books in these pictures are a sample shelf.

## Get your own

You make your own copy and connect it to your own Google account. It's free and takes about 15 minutes: **[follow the setup guide](SETUP.md)**.

The address in this repository's own settings is one person's private shelf, so please make your own copy instead of signing in there.

## Privacy

There's no server, no tracking and no ads. The site is a set of static files. Your books, pages and highlights go straight from your browser to a folder in your Google Drive, and the site can see only the files it made there. This repository holds code only, with no books.

## About this project

I built this for my own reading, with [Claude Code](https://claude.com/claude-code), and I'm sharing it as it is. Copy it and change it however you like. I may not answer issues or take changes, so if you need something different, your own copy is the best place for it.

It works with PDFs only. A scanned book opens fine, but its words can't be selected or searched.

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
| `docs/` | The pictures on this page |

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

## Licence

[MIT](LICENSE) for the site's own code. It includes other people's work under their own licences:

- [PDF.js](https://github.com/mozilla/pdf.js) by Mozilla, in `viewer/`: [Apache 2.0](viewer/LICENSE), with the licences of its parts beside them.
- The [Literata](fonts/OFL-Literata.txt) and [Archivo](fonts/OFL-Archivo.txt) fonts, in `fonts/`: SIL Open Font License 1.1.
