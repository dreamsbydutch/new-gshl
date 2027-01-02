/** Run an async read once per id, including while the first read is pending. */
export function memoizeById<Id extends string, Value>(
  read: (id: Id) => Promise<Value>,
): (id: Id) => Promise<Value> {
  const values = new Map<Id, Promise<Value>>();
  return (id) => {
    const value = values.get(id) ?? read(id);
    values.set(id, value);
    return value;
  };
}
