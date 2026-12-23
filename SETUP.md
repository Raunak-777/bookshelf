# Set up your own bookshelf

You'll have your own copy of the site, on your own address, with your books in your own Google Drive. It's free, takes about 15 minutes, and needs a GitHub account and a Google account. Everything happens in the browser. Google sometimes renames buttons, so if a label is a little different, look for the closest match.

## 1. Make your copy of the site

1. On this page's repository, press **Fork**, keep the name `bookshelf`, and press **Create fork**.
2. In your copy, open **Settings → Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, the branch to `main` and the folder to `/ (root)`. Press **Save**.
3. After a minute or two, your site is at `https://YOUR-NAME.github.io/bookshelf/`, where `YOUR-NAME` is your GitHub name. You can't sign in yet: that's the next part.

GitHub's free plan hosts sites from public repositories only, so your copy of the *code* is public. Your books never go there.

## 2. Let the site use your Google Drive

1. Open <https://console.cloud.google.com> and sign in with the Google account that should hold your books.
2. Press the project picker at the top, then **New project**. Name it `Bookshelf`, press **Create**, and make sure it's selected.
3. Search for **Google Drive API** in the top bar, open it and press **Enable**.
4. Open the menu (☰), then **APIs & Services → OAuth consent screen** (also called **Google Auth Platform**), and press **Get started**.
   - **App name:** `My Bookshelf`. **Support email:** yours.
   - **Audience:** **External**.
   - **Contact information:** your email. Agree to the policy and press **Create**.
   - Don't add a logo: Google reviews apps that have one.
5. Open **Data Access → Add or remove scopes**. Under **Manually add scopes**, paste the line below, then press **Add to table**, **Update** and **Save**.

   ```
   https://www.googleapis.com/auth/drive.file
   ```

   With this permission the site sees only the files it made itself, and nothing else in your Drive.
6. Open **Audience** and press **Publish app**, so it says **In production**. Without this, only testers you list can sign in, and Google asks you to approve the site again every week. Google doesn't require a review for this permission.
7. Open **Clients → Create client**.
   - **Application type:** **Web application**. **Name:** `Bookshelf site`.
   - Under **Authorized JavaScript origins**, add `https://YOUR-NAME.github.io`, with no `/bookshelf` and no slash at the end.
   - Leave **Authorized redirect URIs** empty and press **Create**.
8. Copy the **Client ID**. It ends in `.apps.googleusercontent.com`. You don't need the client secret, so don't put it anywhere.

## 3. Put your client ID in the site

1. In your copy on GitHub, open `js/config.js` and press the pencil to edit it.
2. Replace the ID between the quotes with yours. The one that's there belongs to the original site and won't work on your address.

   ```js
   googleClientId: '1234567890-abc123.apps.googleusercontent.com',
   ```

3. Press **Commit changes**, and wait a minute or two for your site to update.

A client ID isn't a secret. It works only on the address you gave Google in the step before.

## 4. Open it

1. Open your site and press **Sign in with Google**.
2. Tick the box that lets the site use its own Drive files, then continue. The site makes a **My Bookshelf** folder in your Drive.
3. Drop your PDFs onto the page, or open **Menu → Add books from a folder**.

On your other devices, open the same address and sign in once. Your books, pages and highlights follow you.

## If something goes wrong

| What you see | What to do |
|---|---|
| "Error 400: origin_mismatch" | The address in step 2.7 isn't exactly `https://YOUR-NAME.github.io`, or `js/config.js` still has the original ID. Google can take a few minutes to notice a change. |
| "Access blocked" or "only testers can access" | Step 2.6: the app is still in **Testing**. |
| Signed in, but nothing saves | Sign out from the menu, sign in again, and tick the box for Drive files. |
| The page isn't found | Step 1.2, then wait a few minutes. |

## Good to know

- **Add PDFs through the site.** One you drop into the Drive folder yourself stays invisible to it, because it sees only files it made.
- **Your PDFs aren't changed.** Highlights are kept beside them, in `bookshelf-data.json` in the same folder.
- **Sign-in lasts about an hour at a time,** and is renewed quietly as you use the site. If it runs out, press **Sign in to save** at the top. Changes made meanwhile are kept on the device and sent once you're signed in.
- **Without a connection,** the site and any book kept on the device still open.
- **Space:** Google's free 15 GB is shared between Drive, Gmail and Photos.
- **Updates:** press **Sync fork** on your copy to get later versions. Your books and your client ID stay.

## Without Google

Set `googleClientId: ''` and skip part 2. There's no sign-in, and everything stays in that one browser. It doesn't sync, browsers can clear saved data, and the backup file doesn't include the PDFs, so keep your originals.
