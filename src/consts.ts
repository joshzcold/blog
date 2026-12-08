export const SITE_TITLE = "joshzcold";
export const SITE_DESCRIPTION = "Josh's devops blog. Posts about useful scripts, automation, and setup.";

// Prefix a site path with the configured base ("/blog/").
export const url = (path = "") =>
  `${import.meta.env.BASE_URL.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;

export const formatDate = (date: Date) => date.toISOString().slice(0, 10);
