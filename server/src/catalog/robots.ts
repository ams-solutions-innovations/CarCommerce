// robots.txt (RFC 9309): the longest matching rule wins, "Allow" wins a tie.
interface Rule { allow: boolean; path: string }
export interface Robots { allowed(pathAndQuery: string): boolean; crawlDelayMs: number }

export const ROBOTS_ALLOW_ALL: Robots = { allowed: () => true, crawlDelayMs: 0 };
export const ROBOTS_DENY_ALL: Robots = { allowed: () => false, crawlDelayMs: 0 };

/** Matches "*" and a final "$" without a regular expression, so a hostile file stays cheap. */
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split('*');
  if (!path.startsWith(parts[0]!)) return false;
  let at = parts[0]!.length;
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i]!;
    if (anchored && i === parts.length - 1) {
      return path.length - part.length >= at && path.endsWith(part);
    }
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return !anchored || at === path.length;
}

export function parseRobots(text: string, agent: string): Robots {
  const groups: { agents: string[]; rules: Rule[]; delay: number }[] = [];
  let current: (typeof groups)[number] | null = null;
  let namingAgents = false;
  for (const line of text.split(/\r\n|\r|\n/).slice(0, 20000)) {
    const clean = line.split('#')[0]!;
    const colon = clean.indexOf(':');
    if (colon < 0) continue;
    const key = clean.slice(0, colon).trim().toLowerCase();
    const value = clean.slice(colon + 1).trim();
    if (key === 'user-agent') {
      if (!namingAgents || !current) groups.push((current = { agents: [], rules: [], delay: 0 }));
      current.agents.push(value.toLowerCase());
      namingAgents = true;
      continue;
    }
    if (key === 'allow' || key === 'disallow') {
      namingAgents = false;
      if (value && current) current.rules.push({ allow: key === 'allow', path: value });
    } else if (key === 'crawl-delay') {
      namingAgents = false;
      if (current) current.delay = Math.max(0, Number(value.replace(',', '.')) || 0);
    }
  }
  const name = agent.toLowerCase();
  const own = groups.filter((g) => g.agents.includes(name));
  const used = own.length ? own : groups.filter((g) => g.agents.includes('*'));
  const rules = used.flatMap((g) => g.rules);
  return {
    crawlDelayMs: Math.max(0, ...used.map((g) => g.delay * 1000)),
    allowed(path) {
      let best: Rule | null = null;
      for (const rule of rules) {
        if (!matches(rule.path, path)) continue;
        if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
      }
      return best?.allow ?? true;
    },
  };
}
