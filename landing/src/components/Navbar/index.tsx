import { ColorModeToggle } from '@/components/ColorModeToggle';
import { docsHref, SITE } from '@/lib/site';
import styles from './styles.module.css';

const GITHUB_ICON =
  'M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z';

/**
 * The docs' header as it showed on the landing page: the logo, then the color
 * mode switch, Docs and GitHub. It stays put while the page moves beneath it,
 * and its bottom border shows only once the sheet has opened.
 */
export const Navbar = () => (
  <nav aria-label="Main" className={styles.navbar}>
    <div className={styles.inner}>
      <div className={styles.itemsLeft}>
        <a className={styles.brand} href="/">
          <div className={styles.logo}>
            <img
              src="/img/logo-with-text.svg"
              alt={SITE.title}
              className={styles.forLight}
              height={36}
              width={155}
            />
            <img
              src="/img/logo-with-text-dark.svg"
              alt={SITE.title}
              className={styles.forDark}
              height={36}
              width={155}
            />
          </div>
        </a>
      </div>
      <div className={styles.itemsRight}>
        <ColorModeToggle className={styles.colorMode} />
        <a className={`${styles.link} ${styles.docs}`} href={docsHref()}>
          Docs
        </a>
        <a
          href={SITE.repository}
          target="_blank"
          rel="noopener noreferrer"
          className={`${styles.link} ${styles.github}`}
          aria-label="GitHub"
        >
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden>
            <path fill="currentColor" d={GITHUB_ICON} />
          </svg>
        </a>
      </div>
    </div>
  </nav>
);
