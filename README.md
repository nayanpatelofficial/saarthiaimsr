# SAARTHI Mentor–Mentee Dashboard

A local prototype for the AIMSR mentor–mentee workspace. The repository includes a **GitHub Pages static preview** and a separate local Node.js demo.

## Publish the free GitHub preview

1. Create a **public** GitHub repository and upload the files from this folder to its `main` branch. The GitHub-ready ZIP contains only source and setup files; it does not include private account data or recovery-key CSVs.
2. In that repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Open **Actions** and wait for **Deploy SAARTHI GitHub preview** to finish. The workflow deploys only `index.html` and `hod-spec-enhancements.js` to avoid publishing the Node server or private local files.
4. Share the Pages URL shown in the completed workflow. Visitors open that URL directly; they do not run `127.0.0.1` or a batch file.

This preview is deliberately **browser-local only**. It has demo role views, but no shared login/database, password recovery, or recovery keys. Excel changes remain in that visitor's browser. Do not upload real student records or passwords to the preview. The repository and published page are public.

GitHub's free plan includes Pages for public repositories. GitHub Pages serves static files; it does not run the app's Node.js API or database. See [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) and [publishing with GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Local demo on Windows

1. Install Node.js 18 or newer.
2. Double-click **Run SAARTHI.bat**.
3. Keep its terminal window open while using the site. It opens `http://127.0.0.1:4173` in your browser.
4. Sign in with demo Admin login ID `admin` and password `admin@cs`.

You can also start the server from a terminal in this folder with `npm.cmd start`, then open `http://127.0.0.1:4173`.

## Demo accounts

| Role | Login ID | Initial password |
| --- | --- | --- |
| Admin | `admin` | `admin@cs` |
| Principal | `principalaimsr@acropolis.in` | `acro@123` |
| HOD | `hodhumanities@acropolis.in` | `acro@123` |
| HOD | `pragyagoyal@acropolis.edu.in` | `acro@123` |
| HOD | `smritijain@acropolis.in` | `acro@123` |
| HOD | `vaishalisharma@acropolis.in` | `acro@123` |
| Faculty demo | `faculty@demo` | `acro@123` |

## Private local data

The local Node server creates `data/accounts.json` and `data/students.json`. These private files and recovery-key CSVs are excluded from Git and from the GitHub Pages artifact. Keep downloaded recovery-key CSVs private; do not commit or publish them.
