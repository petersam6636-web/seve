export type AppTheme = "light" | "dark";

const themeChangeEvent = "servenext-theme-change";

export function getThemeSnapshot(): AppTheme {
  if (typeof window !== "undefined") {
    try {
      const savedTheme = window.localStorage.getItem("servenext-theme");
      if (savedTheme === "light" || savedTheme === "dark") return savedTheme;
    } catch {
      // Fall back to the active document theme when storage is unavailable.
    }
  }
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function subscribeToTheme(onChange: () => void) {
  if (typeof window === "undefined") return () => {};

  window.addEventListener(themeChangeEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(themeChangeEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setAppTheme(theme: AppTheme) {
  document.documentElement.dataset.theme = theme;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `servenext-theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  try {
    window.localStorage.setItem("servenext-theme", theme);
  } catch {
    // The theme remains active until the page is closed.
  }
  window.dispatchEvent(new Event(themeChangeEvent));
}
