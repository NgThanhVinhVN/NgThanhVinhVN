import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'profile/config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is not set: skipping fetch. Cards will use sample data.');
  process.exit(0);
}

async function gql(query, variables = {}) {
  const r = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  if (!r.ok) throw new Error(`GitHub API HTTP ${r.status}`);
  const j = await r.json();
  if (j.errors) throw new Error(j.errors.map((e) => e.message).join('; '));
  return j.data;
}

const login = cfg.username;
const head = await gql(
  `query($login:String!){user(login:$login){createdAt followers{totalCount}
    pullRequests{totalCount} issues{totalCount}
    contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`,
  { login },
);
const u = head.user;

// All public, owned, non-fork repos: stars + language sizes.
let after = null, repos = 0, stars = 0;
const langs = new Map();
for (;;) {
  const d = await gql(
    `query($login:String!,$after:String){user(login:$login){repositories(ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC,first:100,after:$after){
      totalCount pageInfo{hasNextPage endCursor}
      nodes{stargazerCount languages(first:10,orderBy:{field:SIZE,direction:DESC}){edges{size node{name color}}}}}}}`,
    { login, after },
  );
  const r = d.user.repositories;
  repos = r.totalCount;
  for (const n of r.nodes) {
    stars += n.stargazerCount;
    for (const e of n.languages.edges) {
      const l = langs.get(e.node.name) || { name: e.node.name, color: e.node.color, size: 0 };
      l.size += e.size;
      langs.set(e.node.name, l);
    }
  }
  if (!r.pageInfo.hasNextPage) break;
  after = r.pageInfo.endCursor;
}

// Commits: contributionsCollection covers one year at a time, so add up each year since signup.
const y0 = new Date(u.createdAt).getUTCFullYear();
const y1 = new Date().getUTCFullYear();
let q = '';
for (let y = y0; y <= y1; y++) {
  q += `y${y}:contributionsCollection(from:"${y}-01-01T00:00:00Z",to:"${y}-12-31T23:59:59Z"){totalCommitContributions}`;
}
const cm = await gql(`query($login:String!){user(login:$login){${q}}}`, { login });
const commits = Object.values(cm.user).reduce((a, v) => a + v.totalCommitContributions, 0);

const cal = u.contributionsCollection.contributionCalendar;
const out = {
  login,
  fetchedAt: new Date().toISOString(),
  stats: { commits, prs: u.pullRequests.totalCount, issues: u.issues.totalCount, stars, repos, followers: u.followers.totalCount },
  calendar: {
    total: cal.totalContributions,
    days: cal.weeks.flatMap((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))),
  },
  languages: [...langs.values()].sort((a, b) => b.size - a.size),
};
fs.mkdirSync(path.join(ROOT, 'profile/data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'profile/data/github.json'), JSON.stringify(out, null, 1));
console.log(`Saved profile/data/github.json (${out.calendar.days.length} days, ${out.languages.length} languages).`);
