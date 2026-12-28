import type { Job } from "@/lib/jobs";
import { link } from "@/lib/styles";

const FIT = {
  high: ["High fit", "bg-emerald-100 text-emerald-900"],
  medium: ["Medium fit", "bg-amber-100 text-amber-900"],
  low: ["Low fit", "bg-stone-200 text-stone-800"],
} as const;

export function JobHeading({ job }: { job: Job }) {
  const company = [job.company, job.via_company && `via ${job.via_company}`];
  const details = [...company, job.location, job.salary].filter(Boolean).join(" · ");

  return (
    <div className="min-w-0">
      <h3 className="font-medium">
        {/* The database only accepts links that start with https. */}
        <a href={job.url ?? undefined} target="_blank" rel="noreferrer" className={link}>
          {job.title}
        </a>
      </h3>
      <p className="mt-1 line-clamp-2 text-sm text-stone-600">{details}</p>
    </div>
  );
}

export function FitBadge({ job }: { job: Job }) {
  if (!job.fit) {
    return <span className="shrink-0 text-sm text-stone-600">Not evaluated</span>;
  }
  const [label, color] = FIT[job.fit];
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${color}`}>
      {label}
      {job.score !== null && ` · ${Math.round(job.score * 100)}%`}
    </span>
  );
}
