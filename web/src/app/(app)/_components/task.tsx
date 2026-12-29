import type { ReactNode } from "react";

import { hostOf } from "@/lib/job-link";
import { link } from "@/lib/styles";

type TaskProps = { title: ReactNode; text: string; url?: string; children: ReactNode };

export function Task({ title, text, url, children }: TaskProps) {
  return (
    <li className="flex flex-col items-start justify-between gap-4 border-b border-black py-6 sm:flex-row sm:items-center sm:gap-10">
      <div>
        <h2 className="text-3xl leading-tight">{title}</h2>
        <p className="mt-1 text-quiet">{text}</p>
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className={`mt-1 inline-block py-1 ${link}`}
          >
            {hostOf(url)}
          </a>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </li>
  );
}
