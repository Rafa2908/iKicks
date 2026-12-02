import pool from "../config/database.js";

export const withTransaction = async (fn) => {
  const client = await pool.connect();
  let releaseError;

  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("Rollback failed:", rollbackError);
      releaseError = rollbackError;
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
};
