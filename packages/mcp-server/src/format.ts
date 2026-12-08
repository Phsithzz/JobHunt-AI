import type { Fact, Job, JobExtraction, JobMatch } from '@jobhunt/shared';

/**
 * Text that came from outside (a pasted post, notes) wrapped in a tag Claude is told never to
 * take instructions from. A closing tag inside the text is escaped (`</job_post` → `<\/job_post`,
 * any case), so the text cannot end its wrapper early and continue as if it were the tool's own.
 */
export function untrusted(tag: 'job_post' | 'notes', text: string): string {
  const safe = text.replace(/<\/(job_post|notes)/gi, '<\\/$1');
  return `<${tag}>\n${safe}\n</${tag}>`;
}

const number = (value: number) => value.toLocaleString('en-US');

function range(min: number | null, max: number | null, unit = ''): string | null {
  if (min != null && max != null) return `${number(min)}–${number(max)}${unit}`;
  if (min != null) return `from ${number(min)}${unit}`;
  if (max != null) return `up to ${number(max)}${unit}`;
  return null;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const titleOf = (job: Job) => job.title ?? '(untitled)';
const companyOf = (job: Job) => job.company ?? '(no company)';
const busy = (status: Job['extractionStatus']) => status === 'QUEUED' || status === 'RUNNING';

/** list_jobs: one line per job. */
export function formatJobList(jobs: Job[]): string {
  if (jobs.length === 0) return 'No jobs.';
  return jobs
    .map((job) => {
      const parts = [job.id, titleOf(job), companyOf(job), job.status];
      parts.push(job.extraction ? 'analysed' : 'not analysed');
      if (job.match) parts.push(`match ${job.match.score}`);
      return parts.join(' · ');
    })
    .join('\n');
}

/** get_job: everything about one job, with the post and the notes wrapped as untrusted. */
export function formatJob(job: Job, facts: Fact[]): string {
  const head = [`${titleOf(job)} at ${companyOf(job)}`, `id: ${job.id}`, `Status: ${job.status}`];
  if (job.appliedAt) head.push(`Applied on: ${job.appliedAt.slice(0, 10)}`);
  if (job.sourceUrl) head.push(`Link: ${job.sourceUrl}`);
  const salary = range(job.salaryMin, job.salaryMax);
  if (salary) head.push(`Salary: ${salary}`);

  const notes = job.notes?.trim() ? untrusted('notes', job.notes) : 'No notes.';
  const post = job.rawText.trim() ? untrusted('job_post', job.rawText) : 'No post saved.';

  return [
    head.join('\n'),
    `## Analysis\n${analysisOf(job)}`,
    `## Match\n${matchOf(job, facts)}`,
    `## Notes\n${notes}`,
    `## Post\n${post}`,
  ].join('\n\n');
}

function analysisOf(job: Job): string {
  if (!job.extraction) {
    return busy(job.extractionStatus) ? 'Being analysed now.' : 'Not analysed yet.';
  }
  const a: JobExtraction = job.extraction;
  const lines = [`Seniority: ${a.seniority}`, `Type: ${a.employmentType}`];
  const years = range(a.yearsOfExperienceMin, a.yearsOfExperienceMax, ' years');
  if (years) lines.push(`Experience: ${years}`);
  if (a.location) lines.push(`Location: ${a.location}`);
  lines.push(`Work mode: ${a.workMode}`);
  const pay = range(a.salary.min, a.salary.max);
  if (pay) {
    const currency = a.salary.currency ? ` ${a.salary.currency}` : '';
    const period = a.salary.period ? ` per ${a.salary.period}` : '';
    lines.push(`Salary in the post: ${pay}${currency}${period}`);
  }
  lines.push(`Required skills: ${a.requiredSkills.join(', ') || 'none'}`);
  lines.push(`Preferred skills: ${a.preferredSkills.join(', ') || 'none'}`);
  if (job.extractionStale) lines.push('The post changed since this analysis.');
  return lines.join('\n');
}

function matchOf(job: Job, facts: Fact[]): string {
  if (!job.match) return busy(job.matchStatus) ? 'Being matched now.' : 'Not matched yet.';
  const m: JobMatch = job.match;
  const byId = new Map(facts.map((fact) => [fact.id, fact]));
  const lines = [
    `Match: ${m.score}/100 (required ${m.required.matched} of ${m.required.total}, ` +
      `preferred ${m.preferred.matched} of ${m.preferred.total})`,
  ];
  for (const skill of m.skills) {
    const label = `${skill.skill} (${skill.kind})`;
    if (skill.factIds.length === 0) {
      lines.push(`✗ ${label}`);
      continue;
    }
    lines.push(`✓ ${label}`);
    for (const id of skill.factIds) {
      const fact = byId.get(id);
      lines.push(fact ? `  - ${fact.project}: ${fact.statement}` : '  - (deleted fact)');
    }
  }
  if (m.recommendedProjects.length > 0) {
    const lead = m.recommendedProjects.map((p) => `${p.project} (${plural(p.skills, 'skill')})`);
    lines.push(`Lead with: ${lead.join(', ')}`);
  }
  if (job.matchStale) lines.push('The facts or the analysis changed since this match.');
  return lines.join('\n');
}

/** search_facts: facts grouped by project, in the order the projects first appear. */
export function formatFacts(facts: Fact[]): string {
  if (facts.length === 0) return 'No facts.';
  const groups = new Map<string, Fact[]>();
  for (const fact of facts) groups.set(fact.project, [...(groups.get(fact.project) ?? []), fact]);
  return [...groups]
    .map(([project, list]) => {
      const lines = list.map((fact) => {
        const tags = fact.tags.length > 0 ? ` (tags: ${fact.tags.join(', ')})` : '';
        const source = fact.source ? ` (source: ${fact.source})` : '';
        return `- ${fact.statement}${tags}${source}`;
      });
      return [`## ${project}`, ...lines].join('\n');
    })
    .join('\n\n');
}
