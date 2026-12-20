import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { NativeNhlPlayer } from "../../domains/nhl/nightly-season-stats";

const nameKey = (value: string) =>
  value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** Two official sources agree on ID, name and role before a debutant is provisioned. */
export async function prepareNightlyIdentities(
  existing: readonly { nhlApiId?: string | null }[],
  source: readonly NativeNhlPlayer[],
  readJson: (url: string) => Promise<unknown> = async (url) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(30000),
        });
        if (response.ok) return await response.json();
        if (response.status !== 429 && response.status < 500) break;
      } catch {
        // Retry transport failures without relaxing identity checks.
      }
      if (attempt < 2) await delay(1000 * 2 ** attempt);
    }
    throw Error("Official NHL identity source unavailable");
  },
) {
  const known = new Set(existing.map((p) => Number(p.nhlApiId)));
  const identities = [];
  for (const player of source) {
    if (known.has(player.nhlPlayerId)) continue;
    const sourceUrl = `https://api-web.nhle.com/v1/player/${player.nhlPlayerId}/landing`;
    const body = (await readJson(sourceUrl)) as {
      playerId?: number;
      firstName?: { default?: string };
      lastName?: { default?: string };
      birthDate?: string;
      position?: string;
      currentTeamAbbrev?: string;
      sweaterNumber?: number;
      heightInInches?: number;
      weightInPounds?: number;
      shootsCatches?: string;
      birthCountry?: string;
    };
    const firstName = body.firstName?.default?.trim();
    const lastName = body.lastName?.default?.trim();
    const role =
      body.position === "G" ? "G" : body.position === "D" ? "D" : "F";
    if (
      body.playerId !== player.nhlPlayerId ||
      !firstName ||
      !lastName ||
      firstName.length > 100 ||
      lastName.length > 100 ||
      nameKey(`${firstName} ${lastName}`) !== nameKey(player.name) ||
      !["C", "L", "R", "LW", "RW", "D", "G"].includes(body.position ?? "") ||
      role !== player.fields.posGroup ||
      typeof body.birthDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(body.birthDate) ||
      !Number.isFinite(Date.parse(body.birthDate)) ||
      new Date(body.birthDate).toISOString().slice(0, 10) !== body.birthDate
    )
      throw Error("Official NHL debutant identity sources disagree");
    const statTeams = Array.isArray(player.fields.nhlTeam)
      ? player.fields.nhlTeam
      : [];
    const teamAbbr =
      body.currentTeamAbbrev?.trim() || statTeams.at(-1) || undefined;
    identities.push({
      official: {
        nhlPlayerId: player.nhlPlayerId,
        firstName,
        lastName,
        birthDate: body.birthDate,
        position: body.position!,
        ...(teamAbbr ? { teamAbbr } : {}),
        ...(typeof body.sweaterNumber === "number"
          ? { jerseyNum: body.sweaterNumber }
          : {}),
        ...(typeof body.heightInInches === "number"
          ? { heightInInches: body.heightInInches }
          : {}),
        ...(typeof body.weightInPounds === "number"
          ? { weightInPounds: body.weightInPounds }
          : {}),
        ...(body.shootsCatches ? { handedness: body.shootsCatches } : {}),
        ...(body.birthCountry ? { country: body.birthCountry } : {}),
        sourceUrl,
        sourceFetchedAt: Date.now(),
        sourceSha256: createHash("sha256")
          .update(JSON.stringify(body))
          .digest("hex"),
      },
      source: body,
    });
    known.add(player.nhlPlayerId);
  }
  return identities;
}
