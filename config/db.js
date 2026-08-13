import pkg from "pg";

import dotenv from "dotenv";

dotenv.config();

const { Pool } = pkg;


const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASS,
  port: process.env.DB_PORT,
 connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }

});

// An idle client that dies (network drop, server restart) emits here; without a
// listener pg turns it into an uncaught exception and kills the process.
pool.on("error", (err) => {
  console.error("DB POOL ERROR (idle client):", err);
});

// Runs fn inside a transaction, rolling back if it throws so a failure halfway
// through a multi-statement write cannot leave partial rows behind.
export const withTransaction = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackErr) {
      // Surface the rollback failure but keep the original error as the cause.
      console.error("ROLLBACK FAILED:", rollbackErr);
    }
    throw err;
  } finally {
    client.release();
  }
};

export default pool;