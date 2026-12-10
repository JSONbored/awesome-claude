import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { D1DatabaseLike } from "@/lib/db";

export function sqliteSiteDb(db: DatabaseSync): D1DatabaseLike {
  return {
    prepare: (sql) => ({
      bind: (...values) => {
        const statement = db.prepare(sql);
        const bindings = values as SQLInputValue[];
        return {
          first: async <T>() =>
            (statement.get(...bindings) as T | undefined) ?? null,
          run: async () => ({
            success: true,
            meta: { changes: Number(statement.run(...bindings).changes) },
          }),
          all: async <T>() => ({ results: statement.all(...bindings) as T[] }),
        };
      },
    }),
  };
}
