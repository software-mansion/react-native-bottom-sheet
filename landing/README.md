# Bottom Sheet Landing Page

The landing page for
[React Native Bottom Sheet](https://github.com/software-mansion/react-native-bottom-sheet),
built with Next.js and exported as a static site.

It renders the hero with a live bottom sheet and the Software Mansion ending on
a second sheet that rises over it. Both sheets are the library itself,
`@swmansion/react-native-bottom-sheet`, running on `react-native-web`.

## Getting started

```bash
bun install
bun run dev
```

The page is at http://localhost:3000.

| Script                  | What it does                                                                    |
| ----------------------- | ------------------------------------------------------------------------------- |
| `bun run dev`           | Starts the dev server.                                                          |
| `bun run build`         | Builds the static page into `out/`.                                             |
| `bun run typecheck`     | Type-checks the project.                                                        |
| `bun run fonts:decrypt` | Decrypts the Aeonik fonts into `public/fonts/aeonik` using `AEONIK_PASSPHRASE`. |

### Fonts

The page is set in Aeonik, which is licensed and not committed unencrypted to
this public repository. Without the font files locally, the page falls back to
the system font. To decrypt them locally from
`../.github/private/aeonik.tar.gz.gpg`:

```bash
AEONIK_PASSPHRASE=<passphrase> bun run fonts:decrypt
```

### Configuration

| Variable               | Default                                                     |
| ---------------------- | ----------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL` | `https://bottomsheet.swmansion.com/`                        |
| `NEXT_PUBLIC_DOCS_URL` | `https://docs.swmansion.com/react-native-bottom-sheet/docs` |

## Deploying

Deploys are triggered by `.github/workflows/deploy-landing.yml`:

- Pushes to `main` touching `landing/` trigger a staging deploy
  (`https://bottomsheet.swmtest.xyz`).
- Publishing a stable GitHub release triggers a production deploy
  (`https://bottomsheet.swmansion.com`).
- Manual runs via `workflow_dispatch` can deploy either `staging` or
  `production` from any branch or tag.

## Layout

- `src/app`: the root layout (header, color mode, metadata) and the page.
- `src/components/landing`: the landing page hero, slide stack, and ending.
- `src/components/Navbar`, `Footer`, `ColorModeToggle`, `RollingNumber`: shared
  page chrome and hero UI.
- `src/lib`: site constants, GitHub star count helpers, and light/dark mode.
- `next.config.ts`: static export and `react-native` -> `react-native-web`
  resolution.
- `panda.config.ts`: generates the CSS for `FooterSection.BrandStrip` from
  `@swmansion/ui-components`.
