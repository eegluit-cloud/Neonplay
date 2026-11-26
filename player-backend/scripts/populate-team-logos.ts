/**
 * One-time script: populate logoUrl for all teams using API-Football's /teams endpoint.
 * One request per league → all team logos for that league in one shot.
 * Also sets apiFootballId + logoUrl on teams matched by name.
 *
 * Run: npx ts-node -r tsconfig-paths/register --transpile-only scripts/populate-team-logos.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const AF_KEY = '13478a8eb717fec77182319183bbecde';
const AF_BASE = 'https://v3.football.api-sports.io';

// League ID → seasons to try (most recent working seasons first)
// Covers all leagues that have teams in our DB
const LEAGUE_SEASONS: Array<{ leagueId: number; seasons: number[] }> = [
  // API-Football free plan leagues
  { leagueId: 253, seasons: [2024, 2025, 2026] }, // MLS
  { leagueId: 71,  seasons: [2024, 2025, 2026] }, // Brazil Série A
  { leagueId: 128, seasons: [2024, 2025, 2026] }, // Argentina Primera
  { leagueId: 357, seasons: [2024, 2025] },        // Irish Premier
  { leagueId: 11,  seasons: [2024, 2025, 2026] }, // Copa Sudamericana
  { leagueId: 13,  seasons: [2024, 2025, 2026] }, // Copa Libertadores
  // Major European leagues (fixture data locked on free plan, but /teams may still work)
  { leagueId: 39,  seasons: [2024, 2025] }, // EPL
  { leagueId: 78,  seasons: [2024, 2025] }, // Bundesliga
  { leagueId: 140, seasons: [2024, 2025] }, // La Liga
  { leagueId: 135, seasons: [2024, 2025] }, // Serie A
  { leagueId: 61,  seasons: [2024, 2025] }, // Ligue 1
  { leagueId: 2,   seasons: [2024, 2025] }, // UCL
  { leagueId: 3,   seasons: [2024, 2025] }, // Europa League
  { leagueId: 45,  seasons: [2024, 2025] }, // FA Cup
  { leagueId: 40,  seasons: [2024, 2025] }, // Championship
  { leagueId: 41,  seasons: [2024, 2025] }, // League One
  { leagueId: 42,  seasons: [2024, 2025] }, // League Two
  { leagueId: 307, seasons: [2024, 2025] }, // Saudi Pro League
  { leagueId: 235, seasons: [2024, 2025] }, // Russian Premier League
  { leagueId: 94,  seasons: [2024, 2025] }, // Primeira Liga (Portugal)
  { leagueId: 88,  seasons: [2024, 2025] }, // Eredivisie
  { leagueId: 144, seasons: [2024, 2025] }, // Belgian Pro League
  { leagueId: 103, seasons: [2024, 2025] }, // Eliteserien (Norway)
  { leagueId: 113, seasons: [2024, 2025] }, // Allsvenskan (Sweden)
  { leagueId: 119, seasons: [2024, 2025] }, // Superligaen (Denmark)
  { leagueId: 106, seasons: [2024, 2025] }, // Veikkausliiga (Finland)
  { leagueId: 197, seasons: [2024, 2025] }, // Super League (Greece)
  { leagueId: 169, seasons: [2024, 2025] }, // Super Lig (Turkey)
  { leagueId: 343, seasons: [2024, 2025] }, // Liga MX
  { leagueId: 71,  seasons: [2024, 2025] }, // Brazil Série A
  { leagueId: 72,  seasons: [2024, 2025] }, // Brazil Série B
  { leagueId: 206, seasons: [2024, 2025] }, // Primera División (Chile)
  { leagueId: 239, seasons: [2024, 2025] }, // Primera A (Colombia)
  { leagueId: 265, seasons: [2024, 2025] }, // Chinese Super League
  { leagueId: 98,  seasons: [2024, 2025] }, // J1 League
  { leagueId: 292, seasons: [2024, 2025] }, // K League 1
  { leagueId: 188, seasons: [2024, 2025] }, // Austrian Bundesliga
];

async function fetchAfTeams(leagueId: number, season: number): Promise<Array<{ id: number; name: string; logo: string }>> {
  const url = `${AF_BASE}/teams?league=${leagueId}&season=${season}`;
  const res = await fetch(url, { headers: { 'x-apisports-key': AF_KEY } });
  if (!res.ok) return [];
  const data = await res.json() as { response: Array<{ team: { id: number; name: string; logo: string } }> };
  return (data.response ?? []).map(r => r.team);
}

function normName(name: string): string {
  return name.toLowerCase()
    .replace(/\b(fc|sc|cf|ac|af|sp|ec|se|cr|ad|atletico|athletic)\b/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nameMatch(a: string, b: string): boolean {
  const na = normName(a);
  const nb = normName(b);
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  return false;
}

async function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  console.log('Starting logo population from API-Football /teams...\n');

  // Collect all AF teams across leagues (dedup by AF team ID)
  const afTeamMap = new Map<number, { name: string; logo: string }>();
  let apiCalls = 0;

  for (const { leagueId, seasons } of LEAGUE_SEASONS) {
    for (const season of seasons) {
      const teams = await fetchAfTeams(leagueId, season);
      apiCalls++;
      if (teams.length > 0) {
        for (const t of teams) {
          if (!afTeamMap.has(t.id)) afTeamMap.set(t.id, { name: t.name, logo: t.logo });
        }
        console.log(`League ${leagueId}/${season}: ${teams.length} teams`);
        break; // Got data for this season, skip other seasons
      }
      await sleep(200); // Rate limit: max 30 req/min on free plan
    }
    await sleep(300);
  }

  console.log(`\nAPI calls made: ${apiCalls}`);
  console.log(`Unique AF teams collected: ${afTeamMap.size}\n`);

  // Get all DB teams without logos
  const dbTeams = await prisma.team.findMany({
    where: { logoUrl: null },
    select: { id: true, name: true, slug: true, apiFootballId: true },
  });
  console.log(`DB teams without logo: ${dbTeams.length}`);

  let matched = 0;
  let alreadyLinked = 0;

  for (const dbTeam of dbTeams) {
    let logoUrl: string | null = null;
    let afId: number | null = null;

    // 1. Already has AF ID → derive logo URL directly
    if (dbTeam.apiFootballId) {
      const afData = afTeamMap.get(dbTeam.apiFootballId);
      logoUrl = afData?.logo ?? `https://media.api-sports.io/football/teams/${dbTeam.apiFootballId}.png`;
      afId = dbTeam.apiFootballId;
      alreadyLinked++;
    } else {
      // 2. Search AF team map by name
      for (const [id, data] of afTeamMap) {
        if (nameMatch(dbTeam.name, data.name)) {
          logoUrl = data.logo;
          afId = id;
          break;
        }
      }
    }

    if (logoUrl) {
      try {
        await prisma.team.update({
          where: { id: dbTeam.id },
          data: {
            logoUrl,
            ...(afId && !dbTeam.apiFootballId ? { apiFootballId: afId } : {}),
          },
        });
        matched++;
        if (matched <= 20 || matched % 50 === 0) {
          console.log(`  ✓ ${dbTeam.name} → ${logoUrl.slice(-30)}`);
        }
      } catch {
        // Unique constraint (another team already has this AF ID)
        await prisma.team.update({
          where: { id: dbTeam.id },
          data: { logoUrl },
        });
        matched++;
      }
    }
  }

  const final = await prisma.team.count({ where: { logoUrl: { not: null } } });
  console.log(`\n✅ Done`);
  console.log(`   Matched: ${matched} / ${dbTeams.length}`);
  console.log(`   Total teams with logo now: ${final}`);

  await prisma.$disconnect();
}

main().catch(e => {
  console.error(e);
  prisma.$disconnect();
  process.exit(1);
});
