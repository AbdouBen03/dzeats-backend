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
  // Verify the server certificate by default. DB_SSL_INSECURE=true keeps TLS
  // but skips verification (managed providers with an untrusted chain);
  // DB_SSL=disable turns TLS off entirely for a plain local/in-VPC Postgres.
  ssl:
    process.env.DB_SSL === "disable"
      ? false
      : { rejectUnauthorized: process.env.DB_SSL_INSECURE !== "true" }

});

export default pool;