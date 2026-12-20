const pool = require('./pool');
module.exports = async function userTransaction(userId, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query('SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE', [userId]);
    if (!locked.rowCount) { const e = new Error('Session expired'); e.status = 401; throw e; }
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch (rollbackError) { console.error('Rollback failed'); }
    throw error;
  } finally { client.release(); }
};
