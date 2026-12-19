// Parameterized SQL only ($1), never string concatenation.
export function createUserRepository(pool) {
  return {
    async findById(id) {
      const { rows } = await pool.query(
        'SELECT id, display_name AS "displayName" FROM trial_users WHERE id = $1',
        [id],
      );
      return rows[0] ?? null;
    },
  };
}
