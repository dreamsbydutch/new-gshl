

export function publicRun(row: Record<string, unknown> & { _id: string }) {
  return { ...row, id: row._id };
}
