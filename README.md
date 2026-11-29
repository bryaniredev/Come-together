# Come Together

A small, dependency-free launcher site with two tabs:

1. **GitHub Pages**: every repo on [@bryaniredev](https://github.com/bryaniredev) that has GitHub Pages turned on. The list is fetched live from the public GitHub API each visit, so new Pages sites show up on their own. Each card has a **Quick look** preview, a copy-link button, and a link to the source.
2. **My Links**: add any URL with a name. You can search, edit, delete (with undo), and drag to reorder (or use the arrow keys on the handle). Export and Import move your list between browsers as a JSON file.

## Running it

It's plain HTML, CSS and JavaScript with no build step.

- **GitHub Pages:** in the repo, go to *Settings → Pages*, choose *Deploy from a branch*, then pick your branch and the `/ (root)` folder. The site will be at `https://bryaniredev.github.io/Come-together/`.
- **Locally:** run `python3 -m http.server` in this folder and open <http://localhost:8000>.

## Good to know

- **Saved links stay in this browser.** They're kept in `localStorage`, so they don't sync between devices on their own. Use Export and Import to copy them over.
- **GitHub API limits.** Without signing in, GitHub allows 60 API requests per hour per IP address. The site caches the list for 10 minutes and falls back to the last list it saw (or a built-in snapshot) if GitHub can't be reached.
- **Favicons** for saved links come from Google's favicon service (`www.google.com/s2/favicons`). If an icon can't load, a coloured letter tile shows instead.
- **Username detection.** On `<user>.github.io` the site reads the username from the address, so a fork works with no code changes. The fallback username is set at the top of `app.js`.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `/` or `Ctrl/⌘ K` | Focus search |
| `Enter` in search | Open the first result |
| `Esc` | Clear search, close the preview, or cancel an edit |
| `1` / `2` | Switch tabs |
| `←` / `→` on the tabs | Move between tabs |
| `↑` / `↓` on a drag handle | Reorder a link |
