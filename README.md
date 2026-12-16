# Sasquatch Laser Shoppe

Tyler Morrison’s custom engraving portfolio. The site is static. Contact links open a phone or email app. The inquiry form prepares an email that the visitor can edit, attach photos to and send. Visitors can also copy their message. No form submissions, payment details or visitor photos are stored by the site.

## Work locally

Use Node 22.12+ and npm. Run `npm ci`, then `npm run dev`. The local address appears in the terminal.

- `npm run build` generates the publishable site in `dist/`.
- `npm run preview` serves the last build.
- `npm test` builds and tests the site in a separate local preview using installed Google Chrome. The tests check the gallery, inquiry paths, mobile layout and the actual QR destinations without sending email.

## Publish

Push to `main` to build and publish [sasquatchlaser.com](https://sasquatchlaser.com/) with GitHub Actions. The [Pages workflow](.github/workflows/pages.yml) runs `npm ci` and `npm run build` and publishes only `dist/`. The custom domain is set in the repository’s Pages settings. Squarespace manages DNS.

The contact details and original product photos come from the January 2025 guide. Prices were left out. The large images are illustrations, including the event scene and gallery previews. The project dialogs and memorial section identify the original photos.

## Packaging

The landing link for families is the published site address followed by `#memorials`. Keep this anchor stable for printed stickers.

1. Visit `sticker.html` beside the published home page. The tool is separate from the visitor navigation.
2. Choose the memorial page and verify the final HTTPS address. A local preview defaults to an email QR code. A [ready-to-use email sticker](docs/email-sticker.png) is included.
3. Scan the code with a phone to verify the destination. The site checks the address format but cannot confirm a site is live.
4. Download a 900 × 450 PNG or print ten 3 × 1½ inch labels at actual size on US Letter full-sheet sticker paper. Turn off browser headers and footers. The dotted lines are cutting guides.

## Update

- Edit the page copy, navigation and direct contact links in `index.html`. Changing Tyler’s email or phone also requires updating `src/sticker.js`, the sticker page, the tests and any exported stickers.
- Edit the project descriptions and categories in `src/projects.js`. The gallery uses `public/images/<id>.webp` for each preview. For projects with an original photo, the dialog uses `public/images/originals/<id>.png` and its description from the `original` field. Additional memorial photo buttons in `index.html` use matching project IDs.
- Update the illustration captions and alt text when replacing generated previews with Tyler’s own photography. The page colors and breakpoints live in `src/style.css`. The two local fonts include their licenses in `public/fonts/`.
