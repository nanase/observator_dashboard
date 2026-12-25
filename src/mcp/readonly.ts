export type ReadOnlyDatabase = Pick<D1Database, 'prepare' | 'batch'>;

// D1 のバインディングは読み取り専用に絞れないため、SELECT 以外の文をここで拒む。
// SQLite の SELECT 文は書き込みを含められない。文を続けて書けないよう、セミコロンも拒む
export function readOnly(db: D1Database): ReadOnlyDatabase {
  return {
    prepare(query) {
      if (!/^\s*SELECT\s/i.test(query) || query.includes(';')) {
        throw new Error('only a single SELECT statement is allowed');
      }
      return db.prepare(query);
    },
    batch: (statements) => db.batch(statements),
  };
}
