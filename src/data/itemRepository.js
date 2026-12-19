export function createItemRepository(pool) {
  return {
    async findAll() {
      const { rows } = await pool.query('SELECT id, name, total FROM trial_items ORDER BY id');
      return rows;
    },
    async findById(id) {
      const { rows } = await pool.query('SELECT id, name, total FROM trial_items WHERE id = $1', [id]);
      return rows[0] ?? null;
    },
  };
}
