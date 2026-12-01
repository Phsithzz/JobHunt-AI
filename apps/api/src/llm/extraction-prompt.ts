/**
 * The rules that scored best in the model bake-off (see the M2 design). The job post itself is
 * never part of this text: it goes in the user message, as data.
 */
export function extractionSystemPrompt(schemaJson: string): string {
  return `You extract facts from a job advertisement into JSON.
Rules:
- Use only what the advertisement states. If something is not stated, use null ("unknown" for enums, [] for lists). Never guess.
- Keep title and company as written in the advertisement (any language).
- salary: numbers only, in the stated currency and period. "25K" means 25000. currency is an ISO code such as "THB" (บาท) or "USD". If the salary is negotiable or not given ("ตามตกลง"), min, max, currency and period are all null.
- yearsOfExperienceMin: the minimum years required; 0 if no experience is needed or fresh graduates are welcome.
- requiredSkills: technical skills from the requirements/qualifications that the candidate must have.
- preferredSkills: skills marked as a plus, bonus or nice to have ("จะพิจารณาเป็นพิเศษ", "เป็นข้อดี", "จะดีมาก"), even when they appear inside the requirements list. A skill goes in one list only.
- Use short skill names such as "React", "Node.js", "PostgreSQL"; split "JavaScript/TypeScript" into two skills.
- workMode: remote if fully remote, hybrid if mixed, onsite if office only.
Respond with JSON that matches this schema:
${schemaJson}`;
}

export function extractionUserMessage(text: string): string {
  return `Job advertisement:\n<<<\n${text}\n>>>`;
}
