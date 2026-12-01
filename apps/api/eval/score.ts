import type { JobExtraction } from '@jobhunt/shared';

/**
 * Answer key for one post. Each list holds the acceptable answers; `null` means "not stated" is
 * acceptable. A skill entry may itself be a list of alternatives ("PostgreSQL" or "SQL").
 */
export interface Expected {
  title: string[];
  company: (string | null)[];
  yearsMin: (number | null)[];
  salaryMin: (number | null)[];
  salaryMax: (number | null)[];
  currency: (string | null)[];
  period: (string | null)[];
  workMode: string[];
  location: (string | null)[];
  required: (string | string[])[];
  preferred: (string | string[])[];
  allowed: string[];
}

export interface EvalPost {
  id: string;
  text: string;
  expected: Expected;
}

const ALIASES: Record<string, string> = {
  nodejs: 'node.js',
  'node js': 'node.js',
  node: 'node.js',
  nextjs: 'next.js',
  'next js': 'next.js',
  next: 'next.js',
  reactjs: 'react',
  'react.js': 'react',
  tailwind: 'tailwind css',
  tailwindcss: 'tailwind css',
  postgres: 'postgresql',
  js: 'javascript',
  ts: 'typescript',
  k8s: 'kubernetes',
  'apache kafka': 'kafka',
  'apache spark': 'spark',
};

const canon = (s: string) => {
  const v = s.toLowerCase().replace(/\s+/g, ' ').trim();
  return ALIASES[v] ?? v;
};

const splitSkills = (list: string[]) =>
  list
    .flatMap((s) => s.split(/\s*(?:\/|,|\bor\b|\band\b|หรือ|และ)\s*/i))
    .map(canon)
    .filter(Boolean);

const matches = (skill: string, wanted: string | string[]) =>
  (Array.isArray(wanted) ? wanted : [wanted])
    .map(canon)
    .some((o) => skill === o || skill.includes(o) || o.includes(skill));

const recall = (got: string[], wanted: (string | string[])[]) =>
  wanted.length === 0
    ? 1
    : wanted.filter((w) => got.some((g) => matches(g, w))).length / wanted.length;

const textHas = (value: string | null, keys: (string | null)[]) =>
  keys.some((k) =>
    k === null
      ? value == null || value === ''
      : value != null && value.toLowerCase().includes(k.toLowerCase()),
  );

const oneOf = <T>(value: T | null, keys: (T | null)[]) =>
  keys.some((k) =>
    k === null
      ? value == null
      : value === k || String(value).toUpperCase() === String(k).toUpperCase(),
  );

export interface Score {
  total: number; // out of 9
  missed: string[];
  requiredRecall: number;
  preferredRecall: number;
  /** Skills found in neither the answer key nor the allowed list (often UI noise or guesses). */
  unexpectedSkills: string[];
}

/** Seven fields worth 1 point each, plus recall of required and preferred skills (0–1 each). */
export function score(out: JobExtraction, e: Expected): Score {
  const req = splitSkills(out.requiredSkills);
  const pref = splitSkills(out.preferredSkills);
  const known = [...e.required, ...e.preferred, ...e.allowed].flat();
  const checks: Record<string, boolean> = {
    title: textHas(out.title, e.title),
    company: textHas(out.company, e.company),
    yearsMin: oneOf(out.yearsOfExperienceMin, e.yearsMin),
    salaryRange: oneOf(out.salary.min, e.salaryMin) && oneOf(out.salary.max, e.salaryMax),
    currencyPeriod: oneOf(out.salary.currency, e.currency) && oneOf(out.salary.period, e.period),
    workMode: oneOf(out.workMode, e.workMode),
    location: textHas(out.location, e.location),
  };
  const requiredRecall = recall(req, e.required);
  const preferredRecall = recall(pref, e.preferred);
  return {
    total: Object.values(checks).filter(Boolean).length + requiredRecall + preferredRecall,
    missed: Object.entries(checks)
      .filter(([, ok]) => !ok)
      .map(([name]) => name),
    requiredRecall,
    preferredRecall,
    unexpectedSkills: [...req, ...pref].filter((s) => !known.some((k) => matches(s, k))),
  };
}
