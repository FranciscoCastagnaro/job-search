import type { ReactNode } from "react";

import { companyOf, type Job } from "@/lib/jobs";
import { link } from "@/lib/styles";

type Props = { job: Job; note: string | null; children: ReactNode };

export function JobRow({ job, note, children }: Props) {
  return (
    <li className="flex flex-col justify-between gap-4 border-b border-line py-5 sm:flex-row sm:gap-10">
      <div className="min-w-0">
        <h3 className="text-2xl leading-tight">
          {/* The database only accepts links that start with https. */}
          <a href={job.url!} target="_blank" rel="noreferrer" className={link}>
            {job.title}
          </a>
        </h3>
        <p className="mt-1.5 first-letter:uppercase">{companyOf(job)}</p>
        <p className="line-clamp-1 text-sm text-quiet">{job.location}</p>
        <p className="line-clamp-1 text-sm text-quiet">{job.salary}</p>
        {note && <p className="mt-2 w-fit bg-lime px-2 py-0.5 text-sm">{note}</p>}
      </div>
      {children}
    </li>
  );
}
