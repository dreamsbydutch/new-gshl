import type { GenericValidator } from "convex/values";

export type TableShape = Record<string, GenericValidator>;
export type IndexSpec = string | readonly string[];
export type IndexIdentifier<Name extends string> =
  Name extends `${infer Left}.${infer Right}`
    ? `${Left}_${IndexIdentifier<Right>}`
    : Name;
export type JoinIndexFields<Fields extends readonly string[]> =
  Fields extends readonly []
    ? ""
    : Fields extends readonly [infer Field extends string]
      ? Field
      : Fields extends readonly [
            infer Field extends string,
            ...infer Rest extends readonly string[],
          ]
        ? `${Field}_${JoinIndexFields<Rest>}`
        : string;
export type IndexName<Spec extends IndexSpec> = Spec extends string
  ? `by_${Spec}`
  : Spec extends readonly string[]
    ? `by_${IndexIdentifier<JoinIndexFields<Spec>>}`
    : never;
export type IndexFields<Spec extends IndexSpec> = Spec extends string
  ? [Spec, "_creationTime"]
  : Spec extends readonly string[]
    ? [...Spec, "_creationTime"]
    : never;
export type IndexNames<Indexes extends readonly IndexSpec[]> =
  Indexes[number] extends infer Spec extends IndexSpec
    ? IndexName<Spec>
    : never;
export type MatchingIndexSpec<
  Spec extends IndexSpec,
  Name extends string,
> = Spec extends IndexSpec
  ? Name extends IndexName<Spec>
    ? Spec
    : never
  : never;
export type IndexSpecForName<
  Indexes extends readonly IndexSpec[],
  Name extends string,
> = MatchingIndexSpec<Indexes[number], Name>;
export type TableIndexes<Indexes extends readonly IndexSpec[]> = {
  by_legacyId: ["legacyId", "_creationTime"];
} & {
  [Name in IndexNames<Indexes>]: IndexFields<IndexSpecForName<Indexes, Name>>;
};
