// How to recognise a job by its link. The agents do the same in Python, in
// agents/src/job_agents/search/pages.py: if one changes, the other must change too.

const GREENHOUSE_HOSTS = ["boards.greenhouse.io", "job-boards.greenhouse.io"];
const BOARD_HOSTS = ["jobs.ashbyhq.com", "jobs.lever.co", "jobs.eu.lever.co", ...GREENHOUSE_HOSTS];
const SOURCE_NAMES: Record<string, string> = {
  "getonbrd.com": "Get on Board",
  "himalayas.app": "Himalayas",
};
/** Parameters that say where a visitor came from, not which job it is. */
const TRACKING = ["ref", "source", "src", "gh_src", "lever-source", "trk"];

export function hostOf(link: URL | string): string {
  return new URL(link).hostname.replace(/^www\./, "");
}

export function sourceName(url: URL): string {
  return SOURCE_NAMES[hostOf(url)] ?? hostOf(url);
}

/** Return the same text for links that lead to the same job. */
export function urlKey(url: URL): string {
  const parts = url.pathname.replace(/^\/+|\/+$/g, "").split("/");
  if (sourceName(url) === "Get on Board") {
    // The same job has one path for each language and category.
    return `getonbrd.com/${parts.at(-1)}`.toLowerCase();
  }
  if (BOARD_HOSTS.includes(url.hostname) && parts.length > 1 && parts[0] !== "embed") {
    const isGreenhouse = GREENHOUSE_HOSTS.includes(url.hostname);
    const host = isGreenhouse ? "boards.greenhouse.io" : url.hostname;
    const jobId = isGreenhouse && parts.length > 2 ? parts[2] : parts[1];
    return `https://${host}/${parts[0]}/${jobId}`.toLowerCase();
  }
  const query = new URLSearchParams(
    [...url.searchParams].filter(([name, value]) => value !== "" && !isTracking(name)),
  );
  query.sort();
  const search = query.size > 0 ? `?${query}` : "";
  return `${hostOf(url)}/${parts.join("/")}${search}`.toLowerCase();
}

function isTracking(name: string): boolean {
  return name.toLowerCase().startsWith("utm_") || TRACKING.includes(name.toLowerCase());
}

/** The same title at the same company is the same job, even on two sites. */
export function fingerprint(title: string, company: string): string {
  return (`${title} ${company}`.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []).join(" ");
}
