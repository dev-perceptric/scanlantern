export const THEME_STORAGE_KEY = "sl-theme";

/**
 * Runs before the page paints, so the right theme shows with no flash. It also prints in the light theme.
 * Plain script text: it can't import anything.
 */
export const THEME_SCRIPT = `(function(){try{var k="${THEME_STORAGE_KEY}",d=document.documentElement,m=window.matchMedia("(prefers-color-scheme: light)");function pick(){var s=localStorage.getItem(k);return s==="light"||s==="dark"?s:(m.matches?"light":"dark")}function apply(){d.dataset.theme=pick()}apply();m.addEventListener("change",apply);window.addEventListener("storage",apply);window.addEventListener("beforeprint",function(){d.dataset.theme="light"});window.addEventListener("afterprint",apply)}catch(e){}})();`;
