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
  // Verify the server certificate by default; DB_SSL_INSECURE=true is an
  // explicit, temporary escape hatch for providers with an untrusted chain.
  ssl: {
    rejectUnauthorized: process.env.DB_SSL_INSECURE !== "true",
  }

});

export default pool;