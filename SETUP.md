# Setting up your bookshelf

The site is static. GitHub Pages hosts it, and your books live in your own Google Drive. You do two setups once, which take about 15 minutes. Google sometimes renames buttons, so if a label is slightly different, look for the closest match.

The site's address: **https://raunak-777.github.io/bookshelf/**

---

## Part 1: Google Cloud (lets the site use your Drive)

1. Open **https://console.cloud.google.com** and sign in with the Google account whose Drive should hold your books.
2. **Create a project.** Click the project picker at the top, then **New project**. Name it `Bookshelf` and click **Create**. Make sure it's selected afterwards.
3. **Turn on the Drive API.** Search the top bar for **Google Drive API**, open it and click **Enable**.
4. **Set up the sign-in screen.** Open the menu (☰), then **APIs & Services → OAuth consent screen**. This may be called **Google Auth Platform**. Click **Get started**.
   - **App name:** `My Bookshelf`. **User support email:** your email.
   - **Audience:** choose **External**.
   - **Contact information:** your email. Agree to the policy and click **Create**.
5. **Add yourself as a tester.** Open **Audience**. Under **Test users**, click **Add users**, enter your Gmail address and save.
   - While the app is in **Testing** mode, Google makes you approve it again **every 7 days**. Part 5 removes that.
6. **Add the Drive permission.** Open **Data Access**, then **Add or remove scopes**. Under **Manually add scopes**, paste `https://www.googleapis.com/auth/drive.file`, click **Add to table**, then **Update** and **Save**.
   - This scope lets the site see **only the files it created itself** (your "My Bookshelf" folder). It can't see anything else in your Drive.
7. **Create the client ID.** Open **Clients**, then **Create client**.
   - **Application type:** **Web application**. **Name:** `Bookshelf site`.
   - Under **Authorized JavaScript origins**, add both of these:
     - `https://raunak-777.github.io`
     - `http://localhost:8765` (for testing on this Mac)
   - Leave **Authorized redirect URIs** empty and click **Create**.
8. Copy the **Client ID**. It looks like `1234567890-abc123.apps.googleusercontent.com`. You don't need the client secret, so don't put it anywhere.

## Part 2: Put the client ID in the site

Open `js/config.js` and paste your client ID between the quotes:

```js
googleClientId: '1234567890-abc123.apps.googleusercontent.com',
```

The client ID isn't a secret, so it's fine for it to be in a public repository. Only the origins you listed in step 7 can use it.

## Part 3: GitHub Pages

1. Push this folder to a GitHub repository named `bookshelf` under your account (Claude can do this for you).
2. On GitHub, open the repository's **Settings → Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, the branch to `main` and the folder to `/ (root)`, then click **Save**.
3. After a minute or two, the site is live at **https://raunak-777.github.io/bookshelf/**.

## Part 4: First use

1. Open the site and click **Sign in with Google**. Choose your account.
   - Google may warn that the app isn't verified. That's expected for your own app. Click **Continue** (sometimes it's under **Advanced**).
   - Tick the box that lets the site see its own Drive files, then continue.
2. The site creates a **My Bookshelf** folder in your Drive.
3. **Bring your books over from the Claude artifact:** in the artifact, open the menu (☰), choose **Export shelf file (for the new site)** and click **Copy text**. In the new site, open the menu, choose **Import a shelf file**, paste the text and click **Import**.
4. **Re-attach your PDFs:** for each book, click the book, then **Edit details**, then **Attach** next to PDF. The page you'd reached is kept.

## Part 5: Stop the weekly re-approval (once everything works)

In Google Cloud, open **Audience** and click **Publish app**, so the status changes from **Testing** to **In production**. The site asks only for the non-sensitive `drive.file` permission, so Google shouldn't ask you to go through app verification. If it does ask, staying in Testing still works: you just approve again each week. After publishing, sign out and back in once on each device.

---

On every other device, open the same address and sign in once. Your shelf, pages and highlights follow you.

---

## Good to know

- **Where things are:** your Google Drive has a `My Bookshelf` folder with your PDFs, your cover pictures and `bookshelf-data.json`, which holds your shelf, pages and highlights. Back it up like any other Drive folder.
- **Add PDFs through the site.** A PDF you drop into the folder from the Drive website stays invisible to the site, because it can only see files it made itself.
- **Highlights** are stored in the data file, and the PDF files stay untouched. To get a copy *with* the highlights inside the PDF (for example, to open it in Edge), use the viewer's **Save** (download) button.
- **Sign-in lasts about an hour at a time.** The site renews it quietly when you click on the shelf or in the reader. If it does run out, the chip at the top right shows **Sign in to sync**. Click it. Nothing is lost in the meantime: changes are kept on the device and sent once you're signed in again.
- **Offline:** books you've opened before are cached in the browser, so they open without a connection. Changes sync when you're back online.
- **Phones:** to highlight, long-press to select text, then tap the highlight button.
- **Signing out** (menu → Sign out of Google) removes the shelf and cached PDFs from that device once everything has synced.
- Drive's free 15 GB is shared with Gmail and Photos.
