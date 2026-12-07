/** Shared with the server layout, so this module is not a client module. */
export const STORAGE_KEY = 'theme';
export const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * Runs in <head> before the page paints, so it never flashes the wrong theme.
 * `?theme=dark` or `?theme=light` overrides the choice for one visit. Keep in
 * step with `apply` in colorMode.ts.
 */
export const COLOR_MODE_SCRIPT = `!function(){var t;try{t=new URLSearchParams(location.search).get("theme")||localStorage.getItem("${STORAGE_KEY}")}catch(e){}if(t!=="light"&&t!=="dark")t=null;var d=document.documentElement;d.setAttribute("data-theme",t||(matchMedia("${DARK_QUERY}").matches?"dark":"light"));d.setAttribute("data-theme-choice",t||"system")}()`;
