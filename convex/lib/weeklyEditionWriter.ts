
import {
  applyWeeklyEditionReviewVerdicts,
  buildWeeklyEditionOpenAiRequest,
  buildWeeklyEditionPitchOpenAiRequest,
  buildWeeklyEditionReviewRequest,
  buildWeeklyEditionReviewVerdictRequest,
  extractWeeklyEditionOpenAiText,
  parseWeeklyEditionEditorialReview,
  parseWeeklyEditionStorySubmissions,
  resolveNewsroomModel,
} from "../../src/lib/utils/features/weekly-edition-openai";
import { ConvexError } from "convex/values";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import type {
  WeeklyEdition,
  WeeklyEditionArticleCount,
  WeeklyEditionIssueType,
} from "../../src/lib/types";
import { DEFAULT_WEEKLY_EDITION_ARTICLE_COUNT } from "../../src/lib/utils/features/weekly-edition-articles";
import { internal } from "../_generated/api";
import { isCurrentInjuryEdition } from "../../src/lib/utils/features/weekly-edition-injuries";
import { addEditionInjuryReporting } from "./weeklyEditionInjuries";
import { enrichWeeklyEditionRecords } from "./weeklyEditionRecordEnrichment";
import {
  buildWeeklyEditionChatGptPrompt,
  buildWeeklyEditionStoryScoutPrompt,
  hashWeeklyEditionSource,
  selectWeeklyEditionStoryAssignments,
  validateWeeklyEditionImport,
  validateWeeklyEditionStoryAssignments,
} from "../../src/lib/utils/features/weekly-edition";

export function newsroomModel(requested?: string) {
  return resolveNewsroomModel(requested, process.env.OPENAI_NEWSROOM_MODEL);
}

function openAiErrorMessage(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const error = (value as { error?: unknown }).error;
  if (!error || typeof error !== "object") return "";
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" ? message.trim().slice(0, 300) : "";
}

async function requestNewsroomJson({
  apiKey,
  request,
  failureLabel,
  deadlineAt,
}: {
  apiKey: string;
  request: { model: string; text: { format: { name: string } } };
  failureLabel: string;
  deadlineAt: number;
}) {
  const remainingMs = deadlineAt - Date.now();
  if (remainingMs <= 0) {
    throw new ConvexError(
      "The Newsroom reached its generation time limit before validation finished. No edition was published. Please retry.",
    );
  }
  const modelReceipt = {
    stage: request.text.format.name,
    requestedModel: request.model,
  };
  console.info("Newsroom OpenAI request", modelReceipt);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(Math.min(90_000, remainingMs)),
  });
  const payload: unknown = await response.json().catch(() => null);
  const returnedModel =
    payload && typeof payload === "object" && "model" in payload
      ? payload.model
      : undefined;
  console.info("Newsroom OpenAI response", {
    ...modelReceipt,
    returnedModel: typeof returnedModel === "string" ? returnedModel : null,
    status: response.status,
  });
  if (!response.ok) {
    const detail = openAiErrorMessage(payload);
    throw new Error(
      `OpenAI could not ${failureLabel} (${response.status})${
        detail ? `: ${detail}` : ""
      }`,
    );
  }
  return extractWeeklyEditionOpenAiText(payload);
}

export async function writeNewsroomEdition(
  ctx: ActionCtx,
  args: {
    seasonId: Id<"seasons">;
    weekId: Id<"weeks">;
    issueType: WeeklyEditionIssueType;
    articleCount?: WeeklyEditionArticleCount;
    model?: string;
  },
  editedBy?: Id<"authUsers">,
): Promise<{
  state: "inserted" | "updated";
  model: string;
  articleCount: WeeklyEditionArticleCount;
  edition: WeeklyEdition;
}> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "OpenAI is not configured. Add OPENAI_API_KEY to this Convex deployment.",
    );
  }

  const articleCount =
    args.articleCount ?? DEFAULT_WEEKLY_EDITION_ARTICLE_COUNT;
  const model = newsroomModel(args.model);
  console.info("Newsroom edition model", {
    trigger: editedBy ? "manual" : "automatic",
    requestedModel: args.model ?? null,
    resolvedModel: model,
  });
  const deadlineAt = Date.now() + 8 * 60_000;
  const prepared = await ctx.runMutation(
    internal.weeklyEditions.prepareAiGeneration,
    {
      seasonId: args.seasonId,
      weekId: args.weekId,
      issueType: args.issueType,
      ...(editedBy ? { seasonSelection: "edition" as const } : {}),
    },
  );
  const packet = prepared.facts;
  const injuryContext = isCurrentInjuryEdition(packet, Date.now())
    ? await ctx.runQuery(internal.weeklyEditions.readEditionInjuries, {
        seasonId: (packet.milestone?.analysisSeasonId ??
          packet.season.id) as Id<"seasons">,
        owners: (packet.research?.owners ?? []).map(
          ({ ownerId, teamId, teamName }) => ({
            ownerId,
            teamId,
            teamName,
          }),
        ),
        excludedEditionId: prepared.existingEditionId,
      })
    : null;
  const facts = await addEditionInjuryReporting(
    await enrichWeeklyEditionRecords(ctx, prepared.facts),
    injuryContext,
  );
  const scoutPrompt = buildWeeklyEditionStoryScoutPrompt(facts, articleCount);
  let pitchRaw = await requestNewsroomJson({
    apiKey,
    deadlineAt,
    failureLabel: "run the newsroom pitch meeting",
    request: buildWeeklyEditionPitchOpenAiRequest({
      model,
      prompt: scoutPrompt,
    }),
  });
  let assignments: ReturnType<typeof selectWeeklyEditionStoryAssignments>;
  try {
    assignments = selectWeeklyEditionStoryAssignments(
      facts,
      parseWeeklyEditionStorySubmissions(pitchRaw),
      articleCount,
    );
  } catch (error) {
    const correctionPrompt = [
      scoutPrompt,
      "",
      "PITCH_REVISION_REQUIRED: The pitch desk response failed validation.",
      `Return every supplied writer exactly once, keep each pitch inside that writer's beat, use only exact STORY_LEDGER candidate IDs, and provide enough distinct eligible leads for ${articleCount} different writers.`,
      `VALIDATION_ERROR=${error instanceof Error ? error.message : "Invalid pitch response"}`,
      `REJECTED_PITCHES=${pitchRaw}`,
    ].join("\n");
    pitchRaw = await requestNewsroomJson({
      apiKey,
      deadlineAt,
      failureLabel: "correct the newsroom pitches",
      request: buildWeeklyEditionPitchOpenAiRequest({
        model,
        prompt: correctionPrompt,
      }),
    });
    assignments = selectWeeklyEditionStoryAssignments(
      facts,
      parseWeeklyEditionStorySubmissions(pitchRaw),
      articleCount,
    );
  }
  const prompt = buildWeeklyEditionChatGptPrompt(
    facts,
    assignments,
    articleCount,
  );
  let raw = await requestNewsroomJson({
    apiKey,
    deadlineAt,
    failureLabel: "write the newsletter",
    request: buildWeeklyEditionOpenAiRequest({
      model,
      prompt,
      articleCount,
    }),
  });
  let validation = validateWeeklyEditionImport(raw, facts);
  let validationErrors: string[] = [];
  for (let revision = 0; revision <= 2; revision++) {
    validation = validateWeeklyEditionImport(raw, facts);
    validationErrors =
      validation.valid && validation.content
        ? validateWeeklyEditionStoryAssignments(
            validation.content,
            assignments,
            facts,
          )
        : validation.errors;
    let review:
      | ReturnType<typeof parseWeeklyEditionEditorialReview>
      | undefined;
    if (
      validation.valid &&
      validation.content &&
      validationErrors.length === 0
    ) {
      review = parseWeeklyEditionEditorialReview(
        await requestNewsroomJson({
          apiKey,
          deadlineAt,
          failureLabel: "review the newsletter",
          request: buildWeeklyEditionReviewRequest({
            model,
            facts,
            content: validation.content,
          }),
        }),
        validation.content,
      );
      if (review.errors.length) {
        review = applyWeeklyEditionReviewVerdicts(
          await requestNewsroomJson({
            apiKey,
            deadlineAt,
            failureLabel: "verify the editorial objections",
            request: buildWeeklyEditionReviewVerdictRequest({
              model,
              facts,
              content: validation.content,
              review,
            }),
          }),
          review,
        );
      }
      validationErrors = review.errors;
    }
    if (validation.valid && validationErrors.length === 0) break;
    if (revision === 2) break;

    const priorContent = validation.content;
    if (review?.replacementArticleIds.length) {
      const replacements = new Set(review.replacementArticleIds);
      const retainedAssignments = assignments.filter(
        (assignment) => !replacements.has(assignment.id),
      );
      const excludedLeadCandidateIds = [
        ...new Set(
          assignments.flatMap((assignment) =>
            replacements.has(assignment.id)
              ? [assignment.leadCandidateId]
              : [
                  assignment.leadCandidateId,
                  ...assignment.supportingCandidateIds,
                ],
          ),
        ),
      ];
      const replacementPitches = await requestNewsroomJson({
        apiKey,
        deadlineAt,
        failureLabel: "find distinct replacement stories",
        request: buildWeeklyEditionPitchOpenAiRequest({
          model,
          prompt: [
            scoutPrompt,
            "STORY_REASSIGNMENT_REQUIRED: The copy editor found stories that need different subjects, not cosmetic rewrites.",
            "Keep the retained assignments. Find materially distinct developments in the remaining evidence for the replacement slots. Never merely rephrase a rejected angle or repeat a retained story's central facts. Return every supplied writer exactly once; retained writers can submit zero pitches. Replacement writers must stay within their beats and cannot use any excluded candidate as a lead.",
            `REPLACEMENT_ARTICLE_IDS=${JSON.stringify(review.replacementArticleIds)}`,
            `RETAINED_ASSIGNMENTS=${JSON.stringify(retainedAssignments)}`,
            `EXCLUDED_LEAD_CANDIDATE_IDS=${JSON.stringify(excludedLeadCandidateIds)}`,
            `EDITORIAL_ERRORS=${JSON.stringify(validationErrors)}`,
            `REJECTED_DRAFT=${raw}`,
          ].join("\n"),
        }),
      });
      assignments = selectWeeklyEditionStoryAssignments(
        facts,
        parseWeeklyEditionStorySubmissions(replacementPitches),
        articleCount,
        { retainedAssignments, excludedLeadCandidateIds },
      );
    }
    const correctionPrompt = [
      buildWeeklyEditionChatGptPrompt(facts, assignments, articleCount),
      "",
      "REVISION_REQUIRED: The draft below failed the newsroom validator.",
      `Correct every listed error without changing supported facts, adding claims, or changing the required ${articleCount}-article structure. Return only the corrected JSON object.`,
      "The current EDITOR_ASSIGNMENTS supersede the rejected draft. Write genuinely new stories for replaced assignments. Keep articles without listed errors verbatim; correct the front-page headline/deck if the revised stories require it.",
      `VALIDATION_ERRORS=${JSON.stringify(validationErrors)}`,
      `REJECTED_DRAFT=${raw}`,
    ].join("\n");
    raw = await requestNewsroomJson({
      apiKey,
      deadlineAt,
      failureLabel: "correct the newsletter",
      request: buildWeeklyEditionOpenAiRequest({
        model,
        prompt: correctionPrompt,
        articleCount,
      }),
    });
    // Preserve already accepted copy even if the model rewrites it unnecessarily.
    const revised = validateWeeklyEditionImport(raw, facts);
    if (review && priorContent && revised.valid && revised.content) {
      const affected = new Set(review.affectedArticleIds);
      const priorSections = new Map(
        priorContent.sections.map((section) => [section.id, section]),
      );
      raw = JSON.stringify({
        ...revised.content,
        sections: revised.content.sections.map((section) =>
          affected.has(section.id)
            ? section
            : (priorSections.get(section.id) ?? section),
        ),
      });
    }
  }

  if (!validation.valid || validationErrors.length > 0) {
    throw new ConvexError(
      `OpenAI returned a newsletter that failed validation:\n${validationErrors.join(
        "\n",
      )}`,
    );
  }

  const publicationFacts = facts.research
    ? { ...facts, research: { ...facts.research, assignments, model } }
    : facts;
  const edition = await ctx.runMutation(
    internal.weeklyEditions.finalizeAiGeneration,
    {
      ...prepared,
      facts: publicationFacts,
      sourceHash: hashWeeklyEditionSource(publicationFacts),
      raw,
      editedBy,
      automatic: !editedBy,
    },
  );
  if (!edition) throw new Error("The generated newsletter could not be saved");
  return {
    state: prepared.existingEditionId ? "updated" : "inserted",
    model,
    articleCount,
    edition: edition as unknown as WeeklyEdition,
  };
}
