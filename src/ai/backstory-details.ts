/** Details the mock provider can quote back from a player's backstory. */
export type BackstoryDetails = {
  family: string[];
  token: string | null;
  places: string[];
  skills: string[];
};

const FAMILY = /\bmy\s+((?:little|older|younger|baby|big|twin)\s+)?(brother|sister|mother|father|mom|dad|mum|grandmother|grandfather|gran|grandma|grandpa|aunt|uncle|cousin|twin|family)\b/gi;
const TOKEN = /\btoken\b[^.!?]*?\b(?:is|was)\s+(?:a|an|the|my)?\s*([^.,!?;]{3,80})/i;
const TOKEN_ALT = /\b(?:my|a)\s+([^.,!?;]{3,30}?)\s+(?:is|as)\s+my\s+(?:district\s+)?token\b/i;

const PLACES: [RegExp, string][] = [
  [/\borchards?\b/i, "the orchards"],
  [/\bmines?\b|\bthe seam\b/i, "the mines"],
  [/\bfields?\b/i, "the fields"],
  [/\bwoods\b|\bforest\b/i, "the woods"],
  [/\briver\b/i, "the river"],
  [/\blake\b/i, "the lake"],
  [/\bbakery\b/i, "the bakery"],
  [/\bmarket\b|\bthe hob\b/i, "the market"],
  [/\branch\b|\bpasture\b|\bcattle\b|\bherd\b/i, "the ranch"],
  [/\bkitchen\b/i, "the kitchen"],
  [/\bfence\b/i, "the fence"],
  [/\bmill\b/i, "the mill"],
];

const SKILLS: [RegExp, string][] = [
  [/\bsnares?\b|\btraps?\b/i, "setting snares"],
  [/\bclimb/i, "climbing"],
  [/\bhunt|\bbow\b|\barrows?\b/i, "hunting"],
  [/\bswim/i, "swimming"],
  [/\bfish/i, "fishing"],
  [/\bherbs?\b|\bheal/i, "healing herbs"],
  [/\bsing|\bsong/i, "singing"],
  [/\bfight|\bbrawl|\bwrestl/i, "fighting"],
  [/\bknife|\bknives\b/i, "knife work"],
];

/** Cuts at a word boundary so a quoted detail never ends mid-word. */
function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(" ")).trim();
}

export function extractBackstoryDetails(backstory: string): BackstoryDetails {
  const text = backstory.replace(/\s+/g, " ");
  const family: string[] = [];
  for (const m of text.matchAll(FAMILY)) {
    const rel = `${(m[1] ?? "").toLowerCase()}${m[2].toLowerCase()}`.trim();
    if (!family.includes(rel)) family.push(rel);
  }
  const tokenMatch = text.match(TOKEN) ?? text.match(TOKEN_ALT);
  const token = tokenMatch ? shorten(tokenMatch[1].trim().replace(/^(a|an|the)\s+/i, ""), 50) : null;
  return {
    family,
    token: token && token.length >= 3 ? token : null,
    places: PLACES.filter(([re]) => re.test(text)).map(([, label]) => label),
    skills: SKILLS.filter(([re]) => re.test(text)).map(([, label]) => label),
  };
}

function toSecondPerson(text: string): string {
  return text.replace(/\b(my|our)\b/gi, "your").replace(/\bme\b/gi, "you").replace(/\bI\b/g, "you");
}

/** Caesar's backstory questions, most personal first. Each quotes a detail the player wrote. */
export function backstoryQuestions(name: string, district: number, backstory: string): string[] {
  const d = extractBackstoryDetails(backstory);
  const questions: string[] = [];
  if (d.family[0]) questions.push(`${name}, you told us about your ${d.family[0]}. If they're watching tonight, what would you like to say?`);
  if (d.token) questions.push(`And your district token, the ${toSecondPerson(d.token)}! What's the story behind it?`);
  if (d.places[0]) questions.push(`Tell the Capitol about ${d.places[0]} back in District ${district}. What's life like there?`);
  if (d.skills[0]) questions.push(`I hear you're quite good at ${d.skills[0]}. Will that help you in the arena?`);
  if (d.family[1]) questions.push(`And your ${d.family[1]}? What will they be doing while you're here?`);
  if (d.places[1]) questions.push(`What will you miss most about ${d.places[1]}?`);
  return questions;
}
