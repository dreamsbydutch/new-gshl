import type {
  DefaultFunctionArgs,
  FunctionVisibility,
  RegisteredAction,
  RegisteredMutation,
  RegisteredQuery,
} from "convex/server";
import type { MutationCtx } from "../../convex/_generated/server";

type Row = Record<string, unknown> & { _id: string; _creationTime: number };
type Range = {
  eq: (field: string, value: unknown) => Range;
  lte: (field: string, value: string | number) => Range;
  gte: (field: string, value: string | number) => Range;
};

/** Indexed read/write adapter for handler tests; not a Convex runtime emulator. */
export function mutationFixture() {
  const tables = new Map<string, Map<string, Row>>();
  const scheduled: { delay: number; args: Record<string, unknown> }[] = [];
  let subject: string | null = "commissioner";
  let nextId = 0;
  let creationTime = 0;
  const table = (name: string) => {
    if (!tables.has(name)) tables.set(name, new Map());
    return tables.get(name)!;
  };
  const rows = (name: string) => [...table(name).values()];
  const put = (name: string, id: string, value: Record<string, unknown>) => {
    const entries = table(name);
    const created = entries.get(id)?._creationTime ?? ++creationTime;
    entries.set(id, { ...value, _id: id, _creationTime: created });
  };
  const get = (id: string) => {
    for (const entries of tables.values()) {
      const value = entries.get(id);
      if (value) return value;
    }
    return null;
  };
  put("authUsers", "commissioner", {
    role: "commissioner",
    status: "active",
    email: "test@example.invalid",
  });
  const ctx = {
    auth: { getUserIdentity: async () => (subject ? { subject } : null) },
    db: {
      normalizeId: (name: string, id: string) =>
        table(name).has(id) ? id : null,
      get: async (id: string) => get(id),
      query: (name: string) => {
        const predicates: ((row: Row) => boolean)[] = [];
        let indexFields: string[] = [];
        let direction = 1;
        const select = () =>
          rows(name)
            .filter((row) => predicates.every((match) => match(row)))
            .sort((a, b) => {
              for (const field of indexFields) {
                const left = a[field];
                const right = b[field];
                if (left === right) continue;
                return (String(left) < String(right) ? -1 : 1) * direction;
              }
              return (a._creationTime - b._creationTime) * direction;
            });
        const query = {
          withIndex: (
            _name: string,
            selectRange?: (range: Range) => unknown,
          ) => {
            indexFields = _name.replace(/^by_/, "").split("_");
            const range: Range = {
              eq: (field, value) => {
                predicates.push((row) => row[field] === value);
                return range;
              },
              lte: (field, value) => {
                predicates.push((row) =>
                  typeof value === "number"
                    ? Number(row[field]) <= value
                    : String(row[field]) <= value,
                );
                return range;
              },
              gte: (field, value) => {
                predicates.push((row) =>
                  typeof value === "number"
                    ? Number(row[field]) >= value
                    : String(row[field]) >= value,
                );
                return range;
              },
            };
            selectRange?.(range);
            return query;
          },
          order: (value: "asc" | "desc") => {
            direction = value === "desc" ? -1 : 1;
            return query;
          },
          filter: (
            expression: (q: {
              field: (name: string) => string;
              lte: (field: string, value: number) => (row: Row) => boolean;
            }) => (row: Row) => boolean,
          ) => {
            predicates.push(
              expression({
                field: (field) => field,
                lte: (field, value) => (row) => Number(row[field]) <= value,
              }),
            );
            return query;
          },
          collect: async () => select(),
          first: async () => select()[0] ?? null,
          unique: async () => {
            const matches = select();
            if (matches.length > 1) throw new Error("Expected a unique row");
            return matches[0] ?? null;
          },
          take: async (count: number) => select().slice(0, count),
          paginate: async ({
            numItems,
            cursor,
          }: {
            numItems: number;
            cursor: string | null;
          }) => {
            const offset = Number(cursor ?? 0);
            const all = select();
            return {
              page: all.slice(offset, offset + numItems),
              isDone: offset + numItems >= all.length,
              continueCursor: String(offset + numItems),
            };
          },
        };
        return query;
      },
      insert: async (name: string, value: Record<string, unknown>) => {
        const id = name + ":" + ++nextId;
        put(name, id, value);
        return id;
      },
      patch: async (id: string, value: Record<string, unknown>) => {
        const row = get(id);
        if (!row) throw new Error("Missing row: " + id);
        Object.assign(row, value);
        for (const key of Object.keys(value))
          if (value[key] === undefined) delete row[key];
      },
      replace: async (id: string, value: Record<string, unknown>) => {
        for (const [name, entries] of tables)
          if (entries.has(id)) return put(name, id, value);
        throw new Error("Missing row: " + id);
      },
      delete: async (id: string) => {
        for (const rows of tables.values()) rows.delete(id);
      },
    },
    scheduler: {
      runAfter: async (
        delay: number,
        _fn: unknown,
        args: Record<string, unknown>,
      ) => {
        scheduled.push({ delay, args });
        return "scheduled:" + scheduled.length;
      },
    },
  } as unknown as MutationCtx;
  return {
    ctx,
    put,
    get,
    rows,
    scheduled,
    signIn: (value: string | null) => {
      subject = value;
    },
  };
}

export function invokeMutation<
  Visibility extends FunctionVisibility,
  Args extends DefaultFunctionArgs,
  Result,
>(
  fn:
    | RegisteredMutation<Visibility, Args, Result>
    | RegisteredQuery<Visibility, Args, Result>
    | RegisteredAction<Visibility, Args, Result>,
  ctx: MutationCtx,
  args: Record<string, unknown>,
): Promise<Awaited<Result>>;
export async function invokeMutation(
  fn: unknown,
  ctx: MutationCtx,
  args: Record<string, unknown>,
) {
  return (
    fn as {
      _handler: (
        ctx: MutationCtx,
        args: Record<string, unknown>,
      ) => Promise<unknown>;
    }
  )._handler(ctx, args);
}
