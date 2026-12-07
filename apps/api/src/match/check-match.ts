import type { JobExtraction, JobMatch, MatchOutput } from '@jobhunt/shared';
import type { LabelledFact } from '../facts/select-facts';

/** A skill from the analysis with the short label (S1, S2…) the model sees. */
export interface MatchSkill {
  label: string;
  skill: string;
  kind: 'required' | 'preferred';
}

const MAX_REASON_CHARS = 300;
const MAX_RECOMMENDED_PROJECTS = 3;

/**
 * The skills to match, required first, labelled S1, S2… Blank and repeated names (ignoring
 * case) are dropped, and so is a preferred skill the job also requires.
 */
export function labelSkills(extraction: JobExtraction): MatchSkill[] {
  const seen = new Set<string>();
  const skills: MatchSkill[] = [];
  const add = (names: string[], kind: MatchSkill['kind']) => {
    for (const raw of names) {
      const skill = raw.trim();
      const key = skill.toLowerCase();
      if (skill === '' || seen.has(key)) continue;
      seen.add(key);
      skills.push({ label: `S${skills.length + 1}`, skill, kind });
    }
  };
  add(extraction.requiredSkills, 'required');
  add(extraction.preferredSkills, 'preferred');
  return skills;
}

/**
 * Labels mean nothing to the user: "Fact F1 shows Flutter" becomes "The Recipe App fact shows
 * Flutter". A label the prompt never offered becomes "an unknown fact".
 */
function nameFacts(reason: string, factsByLabel: ReadonlyMap<string, LabelledFact>): string {
  return reason.replace(/\b(?:fact\s+)?(F\d+)\b/gi, (_match, label: string, offset: number) => {
    const fact = factsByLabel.get(label.toUpperCase());
    const text = fact ? `the ${fact.project} fact` : 'an unknown fact';
    const startsSentence = /^\s*$|[.!?]\s+$/.test(reason.slice(0, offset));
    return startsSentence ? text.charAt(0).toUpperCase() + text.slice(1) : text;
  });
}

/**
 * Turns the model's verdicts into a match the user can trust. Only the fact labels this prompt
 * offered count: any other label is dropped and counted, so a made-up citation can never raise
 * the score. The score and the recommended projects are computed here, not by the model.
 */
export function checkMatch(input: {
  skills: MatchSkill[];
  facts: LabelledFact[];
  output: MatchOutput;
}): JobMatch {
  const factsByLabel = new Map(input.facts.map((fact) => [fact.label, fact]));
  const skillLabels = new Set(input.skills.map((skill) => skill.label));
  let rejectedCitations = 0;

  // Every verdict for the same skill label merges into one.
  const merged = new Map<string, { facts: LabelledFact[]; rejected: number; reason: string }>();
  for (const verdict of input.output.verdicts) {
    if (!skillLabels.has(verdict.skill)) continue; // a skill the prompt never listed
    const entry = merged.get(verdict.skill) ?? { facts: [], rejected: 0, reason: '' };
    for (const label of new Set(verdict.facts)) {
      const fact = factsByLabel.get(label);
      if (!fact) {
        entry.rejected += 1;
        continue;
      }
      if (!entry.facts.includes(fact)) entry.facts.push(fact);
    }
    if (entry.reason === '') {
      entry.reason = nameFacts(verdict.reason, factsByLabel).trim().slice(0, MAX_REASON_CHARS);
    }
    merged.set(verdict.skill, entry);
  }

  const skills = input.skills.map(({ label, skill, kind }) => {
    const entry = merged.get(label);
    rejectedCitations += entry?.rejected ?? 0;
    const facts = entry?.facts ?? [];
    // A reason for a skill whose every citation was fake describes evidence that does not exist.
    const onlyFake = facts.length === 0 && (entry?.rejected ?? 0) > 0;
    const reason = entry && entry.reason !== '' && !onlyFake ? entry.reason : null;
    return { skill, kind, facts, factIds: facts.map((fact) => fact.id), reason };
  });

  const coverage = (kind: MatchSkill['kind']) => {
    const ofKind = skills.filter((item) => item.kind === kind);
    return {
      matched: ofKind.filter((item) => item.facts.length > 0).length,
      total: ofKind.length,
    };
  };
  const required = coverage('required');
  const preferred = coverage('preferred');
  const weight = 2 * required.total + preferred.total;
  const score =
    weight === 0 ? 0 : Math.round((100 * (2 * required.matched + preferred.matched)) / weight);

  // A project counts once per matched skill, however many of its facts prove it.
  const projectSkills = new Map<string, number>();
  for (const item of skills) {
    for (const project of new Set(item.facts.map((fact) => fact.project))) {
      projectSkills.set(project, (projectSkills.get(project) ?? 0) + 1);
    }
  }
  const recommendedProjects = [...projectSkills]
    .map(([project, count]) => ({ project, skills: count }))
    .sort((a, b) => b.skills - a.skills || a.project.localeCompare(b.project))
    .slice(0, MAX_RECOMMENDED_PROJECTS);

  return {
    score,
    required,
    preferred,
    skills: skills.map(({ skill, kind, factIds, reason }) => ({ skill, kind, factIds, reason })),
    recommendedProjects,
    rejectedCitations,
  };
}
