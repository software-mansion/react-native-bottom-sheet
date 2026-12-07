import { SITE } from '@/lib/site';

/** How often the star count is fetched again, in seconds. */
const REVALIDATE = 60 * 60;

const REPO_PATH = new URL(SITE.repository).pathname.replace(/^\/|\/$/g, '');

/** The repository's API endpoint, which reports `stargazers_count`. */
export const REPO_API_URL = `https://api.github.com/repos/${REPO_PATH}`;

/**
 * The repository's star count, fetched on the server (at build time, for the
 * static page), or `null` if GitHub can't be reached. Calls within one render
 * share a fetch. The browser keeps it current from there: see `useStarCount`.
 */
export const fetchStarCount = async (): Promise<number | null> => {
  try {
    const response = await fetch(REPO_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      next: { revalidate: REVALIDATE },
    });
    if (!response.ok) return null;
    const { stargazers_count } = (await response.json()) as {
      stargazers_count?: unknown;
    };
    return typeof stargazers_count === 'number' ? stargazers_count : null;
  } catch {
    return null;
  }
};

/** As GitHub shows it: `465`, `1.2k`. */
export const formatStarCount = (count: number) =>
  new Intl.NumberFormat('en', {
    notation: 'compact',
    maximumFractionDigits: 1,
  })
    .format(count)
    .toLowerCase();

/** A star, from GitHub's Octicons, on a 16px grid. */
export const STAR_ICON =
  'M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Zm0 2.445L6.615 5.5a.75.75 0 0 1-.564.41l-3.097.45 2.24 2.184a.75.75 0 0 1 .216.664l-.528 3.084 2.769-1.456a.75.75 0 0 1 .698 0l2.77 1.456-.53-3.084a.75.75 0 0 1 .216-.664l2.24-2.183-3.096-.45a.75.75 0 0 1-.564-.41L8 2.694Z';
